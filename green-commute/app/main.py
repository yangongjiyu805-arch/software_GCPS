"""Green Commute Points – runnable REST API and bundled responsive web client."""
from contextlib import asynccontextmanager
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
import os
import re
import secrets
import hmac
import jwt
from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import JSON, case, select, func, type_coerce, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload
from .db import get_db,SessionLocal,ensure_runtime_schema
from .models import (User, EmailCode, Trip, TripEvidence, Product, MerchantCategory, MerchantApplication, InventoryMovement, PointTransaction, Redemption, Settlement,
                     OutboxEvent, EmissionRule, SupportTicket, SupportMessage, utcnow)
from .assistant_service import configuration, personal_stats, personal_stats_topics, query_model, recommend_products, draft_ticket_reply
from .security import create_token, decode_token, hash_password,verify_password
from .email_service import (CODE_COOLDOWN_SECONDS, CODE_MAX_ATTEMPTS, CODE_TTL_SECONDS,
                            code_digest, generate_code, normalize_email, send_email_code)
from .services import (BusinessError, submit_trip,redeem,refund_redemption,process_pending,stats,serial_user,
                       serial_inventory_movement,adjust_inventory,backfill_inventory_opening,
                       serial_trip,serial_trip_detail,serial_product,serial_redemption,serial_settlement,
                       serial_point_transaction,ledger_summary,backfill_ledger_snapshots,
                       fulfill_redemption,settle_redemption,calculate_with_factors,ensure_default_rule,
                       get_active_rule,rule_snapshot,create_emission_rule,account_name)

Username=Annotated[str,Field(min_length=3,max_length=48,pattern=r'^[a-zA-Z0-9_]+$')]
Password=Annotated[str,Field(min_length=8,max_length=128)]
LoginPassword=Annotated[str,Field(min_length=1,max_length=128)]
StoreName=Annotated[str,StringConstraints(strip_whitespace=True,min_length=1,max_length=80)]
CategoryName=Annotated[str,StringConstraints(strip_whitespace=True,min_length=1,max_length=40)]
ProductName=Annotated[str,StringConstraints(strip_whitespace=True,min_length=2,max_length=90)]
InventoryNote=Annotated[str,StringConstraints(strip_whitespace=True,min_length=2,max_length=200)]
ManagedRole=Literal['resident','merchant']
EventState=Literal['all','pending','failed','done']
EmailAddress=Annotated[str,StringConstraints(strip_whitespace=True,min_length=6,max_length=254,
                                             pattern=r'^[^\s@]+@[^\s@]+\.[^\s@]+$')]
EmailCodeValue=Annotated[str,Field(min_length=6,max_length=6,pattern=r'^\d{6}$')]

class LoginIn(BaseModel):
    username: Username
    password: LoginPassword
class RegisterIn(BaseModel):
    username: Username
    password: Password
class EmailCodeRequestIn(BaseModel):
    email: EmailAddress
class EmailLoginIn(BaseModel):
    email: EmailAddress
    code: EmailCodeValue
class EmailRegisterIn(BaseModel):
    email: EmailAddress
    code: EmailCodeValue
class MerchantCreateIn(BaseModel):
    username: Username
    display_name: StoreName
    password: Password
class MerchantApplicationIn(MerchantCreateIn):
    contact_name: Annotated[str,StringConstraints(strip_whitespace=True,min_length=1,max_length=80)]
    contact: Annotated[str,StringConstraints(strip_whitespace=True,min_length=3,max_length=120)]
class MerchantReviewIn(BaseModel):
    decision: Literal['APPROVED','REJECTED']
class AccountUpdateIn(BaseModel):
    username: Username|None=None
    display_name: StoreName|None=None
    enabled: bool|None=None
class PasswordResetIn(BaseModel):
    password: Password
class CategoryIn(BaseModel):
    name: CategoryName
class TripIn(BaseModel):
    client_trip_id: str=Field(min_length=6,max_length=72,pattern=r'^[a-zA-Z0-9_-]+$')
    mode: str
    custom_mode_name: Annotated[str,StringConstraints(strip_whitespace=True,min_length=1,max_length=40)]|None=None
    origin: Annotated[str,StringConstraints(strip_whitespace=True,max_length=120)]|None=None
    destination: Annotated[str,StringConstraints(strip_whitespace=True,max_length=120)]|None=None
    distance_km: Decimal
    source: Literal['manual','simulated','imported','partner']='simulated'
    evidence_reference: str|None=Field(default=None,max_length=120)
class RedemptionIn(BaseModel):
    product_id: int=Field(strict=True)
    request_id: str|None=Field(default=None,min_length=1,max_length=72,pattern=r'^[a-zA-Z0-9_-]+$')
class EmissionRuleIn(BaseModel):
    version: str=Field(min_length=1,max_length=32,pattern=r'^[a-zA-Z0-9._-]+$')
    name: str=Field(min_length=2,max_length=120)
    baseline_g_per_km: int=Field(ge=1,le=1000)
    points_per_kg: int=Field(ge=1,le=100)
    mode_g_per_km: dict[str,int]
class ProductIn(BaseModel):
    name: ProductName
    description: str=Field(default='',max_length=300)
    category: CategoryName='生活好物'
    icon: str=Field(default='gift',max_length=16)
    cost: int=Field(ge=1,le=100000)
    stock: int=Field(ge=0,le=100000)
class ProductUpdateIn(BaseModel):
    name: ProductName|None=None
    description: str|None=Field(default=None,max_length=300)
    category: CategoryName|None=None
    icon: str|None=Field(default=None,max_length=16)
    cost: int|None=Field(default=None,ge=1,le=100000)
    active: bool|None=None
class InventoryAdjustIn(BaseModel):
    operation_id: str=Field(min_length=6,max_length=72,pattern=r'^[a-zA-Z0-9_-]+$')
    quantity: int=Field(ge=-100000,le=100000)
    note: InventoryNote
class FulfillIn(BaseModel):
    status: str=Field(pattern='^(FULFILLED)$')

# Support-center and AI request schemas: strongly validated at the API edge.
class TicketCreateIn(BaseModel):
    category: Literal['积分问题', '行程问题', '兑换订单', '账号帮助', '其他']
    subject: str=Field(min_length=4,max_length=100)
    content: str=Field(min_length=5,max_length=2000)

class TicketMessageIn(BaseModel):
    content: str=Field(min_length=1,max_length=2000)

class TicketStatusIn(BaseModel):
    status: Literal['OPEN', 'IN_PROGRESS', 'RESOLVED']

class ChatTurn(BaseModel):
    role: Literal['user','assistant']
    content: str=Field(min_length=1,max_length=1500)

class AssistantChatIn(BaseModel):
    message: str=Field(min_length=1,max_length=1500)
    history: list[ChatTurn]=Field(default_factory=list,max_length=8)

def _seed(db):
    if db.scalar(select(func.count()).select_from(User)):
        return
    users={}
    for username,name,role in [('resident','林同学','resident'),('merchant','青禾商户','merchant'),('admin','平台管理员','admin')]:
        u=User(username=username,display_name=name,role=role,password_hash=hash_password(os.getenv('DEMO_PASSWORD','Demo@123456')))
        db.add(u);db.flush();users[role]=u
    catalog=[
        ('地铁单程体验券','可用于一次城市轨道交通体验（演示商品）','交通优惠','train',12,40),
        ('城市骑行体验券','绿色骑行主题礼券（演示商品）','绿色出行','bike',25,25),
        ('可循环帆布袋','环保材质，日常购物可重复使用','环保好物','bag',35,30),
        ('城市绿植盲盒','桌面绿植兑换凭证（演示商品）','生活好物','plant',55,16),
        ('低碳咖啡券','自带杯享受咖啡福利（演示商品）','生活好物','coffee',18,45),
        ('公益植树证书','模拟公益植树参与电子凭证','公益捐赠','leaf',80,50),
    ]
    for category in sorted({item[2] for item in catalog}):
        db.add(MerchantCategory(merchant_id=users['merchant'].id,name=category))
    for name,desc,cat,icon,cost,stock in catalog:
        db.add(Product(merchant_id=users['merchant'].id,name=name,description=desc,category=cat,icon=icon,cost=cost,stock=stock))
    db.commit()

@asynccontextmanager
async def lifespan(app:FastAPI):
    production=os.getenv('ENVIRONMENT')=='production'
    if production and (os.getenv('JWT_SECRET','') in ('','local-dev-secret-REPLACE-BEFORE-DEPLOYMENT')):
        raise RuntimeError('Set a strong JWT_SECRET before production deployment')
    ensure_runtime_schema()
    with SessionLocal() as db:
        if not production and os.getenv('SEED_DEMO_DATA')=='1':
            _seed(db)
        ensure_default_rule(db)
        process_pending(db,limit=None)
        backfill_ledger_snapshots(db)
        backfill_inventory_opening(db)
    yield

app=FastAPI(title='城市绿色出行积分系统',description='碳减排模拟、积分商城、客服工单与可选真实大模型',version='1.2.0',lifespan=lifespan)

@app.middleware('http')
async def prevent_api_caching(request,call_next):
    response=await call_next(request)
    if request.url.path.startswith('/api/'):
        response.headers['Cache-Control']='no-store'
    return response

@app.exception_handler(BusinessError)
async def business_handler(_,exc:BusinessError):
    from fastapi.responses import JSONResponse
    return JSONResponse(status_code=exc.status_code,content={'detail':exc.message})

bearer_auth=HTTPBearer(auto_error=False)

def current_user(credentials:HTTPAuthorizationCredentials|None=Depends(bearer_auth),db:Session=Depends(get_db)):
    if not credentials:
        raise HTTPException(status_code=401,detail='请先登录')
    try:
        user_id,session_version=decode_token(credentials.credentials)
        u=db.get(User,user_id)
        if not u or not u.enabled or u.session_version!=session_version:
            raise ValueError()
        return u
    except (jwt.PyJWTError,ValueError,TypeError,KeyError):
        raise HTTPException(status_code=401,detail='登录已过期，请重新登录')

def require_role(*roles):
    def wrapped(u:User=Depends(current_user)):
        if u.role not in roles:raise HTTPException(status_code=403,detail='无权限执行该操作')
        return u
    return wrapped

@app.get('/api/health')
def health():return {'ok':True,'service':'green-commute','version':app.version}

@app.post('/api/auth/login')
def login(payload:LoginIn,db:Session=Depends(get_db)):
    u=db.scalar(select(User).where(User.username==payload.username))
    if not u:
        application=db.scalar(select(MerchantApplication).where(MerchantApplication.username==payload.username)
                              .order_by(MerchantApplication.id.desc()).limit(1))
        if application and application.password_hash and verify_password(payload.password,application.password_hash):
            if application.status=='PENDING':
                raise HTTPException(status_code=403,detail='商户申请正在审核，请等待管理员处理')
            if application.status=='REJECTED':
                raise HTTPException(status_code=403,detail='商户申请未通过，可重新提交申请')
    if not u or not u.enabled or not verify_password(payload.password,u.password_hash):
        raise HTTPException(status_code=401,detail='用户名或密码错误')
    return {'access_token':create_token(u.id,u.session_version),'token_type':'bearer','user':serial_user(u)}

def commit_unique(db:Session,message:str):
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409,detail=message) from exc

@app.post('/api/auth/merchant-applications',status_code=201)
def apply_for_merchant(payload:MerchantApplicationIn,db:Session=Depends(get_db)):
    if db.scalar(select(User.id).where(User.username==payload.username)) is not None:
        raise HTTPException(status_code=409,detail='用户名已存在')
    application=MerchantApplication(
        username=payload.username,pending_username=payload.username,display_name=payload.display_name,
        contact_name=payload.contact_name,contact=payload.contact,password_hash=hash_password(payload.password))
    db.add(application)
    commit_unique(db,'该用户名已有待审核的商户申请')
    return {'id':application.id,'status':application.status}

@app.post('/api/auth/register',status_code=201)
def register(payload:RegisterIn,db:Session=Depends(get_db)):
    u=User(username=payload.username,display_name=payload.username,password_hash=hash_password(payload.password),
           role='resident',balance=0)
    db.add(u)
    commit_unique(db,'用户名已存在')
    db.refresh(u)
    return {'access_token':create_token(u.id,u.session_version),'token_type':'bearer','user':serial_user(u)}

@app.post('/api/auth/email/send-code')
def send_email_login_code(payload:EmailCodeRequestIn,db:Session=Depends(get_db)):
    email=normalize_email(payload.email)
    latest=db.scalar(select(EmailCode).where(EmailCode.email==email)
                     .order_by(EmailCode.created_at.desc(),EmailCode.id.desc()))
    now=utcnow()
    if latest and (now-latest.created_at).total_seconds()<CODE_COOLDOWN_SECONDS:
        raise HTTPException(status_code=429,detail='验证码发送过于频繁，请稍后再试')
    code=generate_code()
    try:
        send_email_code(email,code)
    except RuntimeError as exc:
        raise HTTPException(status_code=503,detail=str(exc)) from exc
    db.add(EmailCode(email=email,code_hash=code_digest(email,code),
                     expires_at=now+timedelta(seconds=CODE_TTL_SECONDS)))
    db.commit()
    return {'ok':True,'expires_in':CODE_TTL_SECONDS,'cooldown':CODE_COOLDOWN_SECONDS}

def consume_email_code(db:Session,email:str,code:str):
    code_row=db.scalar(select(EmailCode).where(EmailCode.email==email,EmailCode.used_at.is_(None))
                       .order_by(EmailCode.created_at.desc(),EmailCode.id.desc()))
    now=utcnow()
    if code_row is None or code_row.expires_at<=now or code_row.attempts>=CODE_MAX_ATTEMPTS:
        raise HTTPException(status_code=401,detail='验证码无效或已过期')
    if not hmac.compare_digest(code_row.code_hash,code_digest(email,code)):
        code_row.attempts+=1
        db.commit()
        raise HTTPException(status_code=401,detail='验证码错误')
    code_row.used_at=now
    return now

def email_session_response(db:Session,u:User):
    db.commit()
    db.refresh(u)
    return {'access_token':create_token(u.id,u.session_version),'token_type':'bearer','user':serial_user(u)}

@app.post('/api/auth/email/register',status_code=201)
def email_register(payload:EmailRegisterIn,db:Session=Depends(get_db)):
    email=normalize_email(payload.email)
    if db.scalar(select(User).where(User.email==email)):
        raise HTTPException(status_code=409,detail='该邮箱已注册，请直接登录')
    consume_email_code(db,email,payload.code)
    local=re.sub(r'[^a-zA-Z0-9_]+','_',email.split('@',1)[0]).strip('_')[:24] or 'user'
    username=f'email_{local}_{secrets.token_hex(4)}'[:48]
    u=User(username=username,email=email,display_name=local[:80] or '居民',
           password_hash=hash_password(secrets.token_urlsafe(32)),role='resident',balance=0)
    db.add(u)
    try:
        return email_session_response(db,u)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409,detail='邮箱注册冲突，请重新获取验证码') from exc

@app.post('/api/auth/email/login')
def email_login(payload:EmailLoginIn,db:Session=Depends(get_db)):
    email=normalize_email(payload.email)
    u=db.scalar(select(User).where(User.email==email))
    if u is None:
        raise HTTPException(status_code=404,detail='该邮箱尚未注册，请先进行邮箱注册')
    if not u.enabled:
        raise HTTPException(status_code=403,detail='账号已停用，请联系管理员')
    consume_email_code(db,email,payload.code)
    return email_session_response(db,u)

@app.get('/api/me')
def me(u:User=Depends(current_user),db:Session=Depends(get_db)):
    db.refresh(u);return serial_user(u)

@app.get('/api/rules')
def rules(db:Session=Depends(get_db)):
    rule=get_active_rule(db)
    result=rule_snapshot(rule)
    result.update(rounding='向下取整到整积分',note='按当前排放规则估算，结果不用于官方碳核证')
    return result

@app.get('/api/admin/rules')
def admin_rules(u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    rows=db.scalars(select(EmissionRule).order_by(EmissionRule.id.desc())).all()
    return [rule_snapshot(x) for x in rows]

@app.post('/api/admin/rules',status_code=201)
def add_emission_rule(payload:EmissionRuleIn,u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    rule=create_emission_rule(db,payload.version,payload.name,payload.baseline_g_per_km,
                              payload.points_per_kg,payload.mode_g_per_km)
    return rule_snapshot(rule)

@app.get('/api/carbon/calculate')
def carbon_calculate(mode: str, distance_km: Decimal, db:Session=Depends(get_db)):
    rule=get_active_rule(db)
    factors={x.mode:x.grams_per_km for x in rule.factors}
    if mode not in factors:
        raise BusinessError('当前规则不支持该出行方式')
    distance_m, saved_g, points = calculate_with_factors(
        mode,distance_km,rule.baseline_g_per_km,factors[mode],rule.points_per_kg)
    return {'mode':mode,'distance_km':distance_m/1000,
            'baseline_g_per_km':rule.baseline_g_per_km,'mode_g_per_km':factors[mode],
            'saved_g':saved_g,'saved_kg':saved_g/1000,'points':points,
            'rule_version':rule.version,
            'formula':'floor(distance_m × (baseline_g_per_km - mode_g_per_km) / 1000)'}

@app.post('/api/trips')
def add_trip(payload:TripIn,u:User=Depends(require_role('resident')),db:Session=Depends(get_db)):
    trip=submit_trip(db,u.id,payload.client_trip_id,payload.mode,payload.distance_km,
                     payload.source,payload.evidence_reference,custom_mode_name=payload.custom_mode_name,
                     origin=payload.origin,destination=payload.destination)
    process_pending(db,limit=1,kind='TripSubmitted',ref_id=trip.id)
    db.refresh(trip)
    db.refresh(u)
    return {'trip':serial_trip(trip),'balance':u.balance}

@app.get('/api/trips')
def my_trips(u:User=Depends(require_role('resident')),db:Session=Depends(get_db)):
    rows=db.scalars(select(Trip).where(Trip.user_id==u.id).order_by(Trip.id.desc()).limit(100)).all()
    return [serial_trip(x) for x in rows]

@app.get('/api/trips/history')
def trip_history(page:int=Query(default=1,ge=1),page_size:int=Query(default=10,ge=1,le=50),
                 mode:Literal['all','bus','metro','bike','walk']='all',
                 status:Literal['all','AWARDED','PENDING']='all',
                 search:str=Query(default='',max_length=72),start_date:date|None=None,end_date:date|None=None,
                 zone:str=Query(default='UTC',alias='timezone',max_length=80),
                 u:User=Depends(require_role('resident')),db:Session=Depends(get_db)):
    q=select(Trip).where(Trip.user_id==u.id)
    if mode!='all':q=q.where(Trip.mode==mode)
    if status!='all':q=q.where(Trip.status==status)
    if start_date and end_date and start_date>end_date:
        raise HTTPException(status_code=422,detail='开始日期不能晚于结束日期')
    try:
        local_zone=ZoneInfo(zone)
        if start_date:
            start=datetime.combine(start_date,time.min,local_zone).astimezone(timezone.utc)
            q=q.where(Trip.created_at>=start.replace(tzinfo=None))
        if end_date:
            end=datetime.combine(end_date+timedelta(days=1),time.min,local_zone).astimezone(timezone.utc)
            q=q.where(Trip.created_at<end.replace(tzinfo=None))
    except (ZoneInfoNotFoundError,ValueError,OverflowError) as exc:
        raise HTTPException(status_code=422,detail='日期或时区无效') from exc
    if search.strip():
        # Match the same first evidence used by serial_trip; tolerate legacy non-JSON payloads.
        payload=select(TripEvidence.payload).where(TripEvidence.trip_id==Trip.id).order_by(TripEvidence.id).limit(1).scalar_subquery()
        safe_payload=type_coerce(case((func.json_valid(payload)==1,payload),else_='{}'),JSON)
        name=safe_payload['custom_mode_name'].as_string()
        q=q.where(Trip.client_trip_id.icontains(search.strip(),autoescape=True) |
                  name.icontains(search.strip(),autoescape=True))
    total=db.scalar(select(func.count()).select_from(q.subquery()))
    pages=max(1,(total+page_size-1)//page_size)
    page=min(page,pages)
    rows=db.scalars(q.options(selectinload(Trip.calculation),selectinload(Trip.evidence))
                    .order_by(Trip.created_at.desc(),Trip.id.desc()).offset((page-1)*page_size).limit(page_size)).all()
    return {'items':[serial_trip(row) for row in rows],'total':total,'page':page,'page_size':page_size,'pages':pages}

@app.get('/api/trips/{trip_id}')
def trip_detail(trip_id:int,u:User=Depends(require_role('resident')),db:Session=Depends(get_db)):
    row=db.get(Trip,trip_id)
    if not row or row.user_id!=u.id:
        raise HTTPException(status_code=404,detail='行程不存在')
    return serial_trip_detail(row,db)

@app.get('/api/wallet')
def wallet(limit:int=Query(default=100,ge=1,le=200),before_id:int|None=Query(default=None,ge=1),
           start_date:date|None=None,end_date:date|None=None,
           direction:Literal['all','income','expense']='all',
           zone:str=Query(default='UTC',alias='timezone',max_length=80),
           u:User=Depends(require_role('resident')),db:Session=Depends(get_db)):
    db.refresh(u)
    q=select(PointTransaction).where(PointTransaction.user_id==u.id)
    if start_date and end_date and start_date>end_date:
        raise HTTPException(status_code=422,detail='开始日期不能晚于结束日期')
    try:
        local_zone=ZoneInfo(zone)
        if start_date:
            start=datetime.combine(start_date,time.min,local_zone).astimezone(timezone.utc)
            q=q.where(PointTransaction.created_at>=start.replace(tzinfo=None))
        if end_date:
            end=datetime.combine(end_date+timedelta(days=1),time.min,local_zone).astimezone(timezone.utc)
            q=q.where(PointTransaction.created_at<end.replace(tzinfo=None))
    except (ZoneInfoNotFoundError,ValueError,OverflowError) as exc:
        raise HTTPException(status_code=422,detail='日期或时区无效') from exc
    if direction=='income':
        q=q.where(PointTransaction.delta>0)
    elif direction=='expense':
        q=q.where(PointTransaction.delta<0)
    if before_id is not None:q=q.where(PointTransaction.id<before_id)
    rows=db.scalars(q.order_by(PointTransaction.id.desc()).limit(limit+1)).all()
    has_more=len(rows)>limit
    rows=rows[:limit]
    result=ledger_summary(db,u.id)
    result.update(transactions=[serial_point_transaction(x) for x in rows],
                 page_size=limit,next_before_id=rows[-1].id if has_more and rows else None)
    return result

@app.get('/api/products')
def products(merchant_id:int|None=None,u:User=Depends(require_role('resident')),db:Session=Depends(get_db)):
    q=select(Product,User.display_name).join(User,User.id==Product.merchant_id).where(
        Product.active.is_(True),User.enabled.is_(True))
    if merchant_id is not None:q=q.where(Product.merchant_id==merchant_id)
    return [serial_product(p,name) for p,name in db.execute(q.order_by(Product.id)).all()]

@app.post('/api/products/recommendations')
async def product_recommendations(u:User=Depends(require_role('resident')),db:Session=Depends(get_db)):
    return await recommend_products(db,u)

def merchant_directory(db:Session,enabled_only:bool):
    product_count=func.count(case((Product.active.is_(True),Product.id)))
    q=select(User.id,User.display_name,product_count).outerjoin(Product,Product.merchant_id==User.id)
    q=q.where(User.role=='merchant')
    if enabled_only:
        q=q.where(User.enabled.is_(True))
    rows=db.execute(q.group_by(User.id,User.display_name).order_by(User.id)).all()
    return [{'id':id,'display_name':name,'product_count':count} for id,name,count in rows]

@app.get('/api/merchants')
def merchants(u:User=Depends(require_role('resident')),db:Session=Depends(get_db)):
    return merchant_directory(db,enabled_only=True)

@app.post('/api/redemptions')
def create_redemption(payload:RedemptionIn,u:User=Depends(require_role('resident')),db:Session=Depends(get_db)):
    result=redeem(db,u.id,payload.product_id,payload.request_id)
    process_pending(db,limit=1,kind='RedemptionCreated',ref_id=result.id)
    db.refresh(result);db.refresh(u)
    return {'redemption':serial_redemption(result),'balance':u.balance}

@app.get('/api/redemptions')
def my_redemptions(u:User=Depends(require_role('resident')),db:Session=Depends(get_db)):
    return [serial_redemption(r) for r in db.scalars(select(Redemption).where(Redemption.user_id==u.id).order_by(Redemption.id.desc()).limit(100)).all()]

def owned_redemption(db:Session,user_id:int,redemption_id:int):
    row=db.scalar(select(Redemption).where(Redemption.id==redemption_id,Redemption.user_id==user_id))
    if row is None:
        raise HTTPException(status_code=404,detail='兑换订单不存在')
    return row

@app.get('/api/redemptions/{redemption_id}')
def my_redemption_detail(redemption_id:int,u:User=Depends(require_role('resident')),db:Session=Depends(get_db)):
    return serial_redemption(owned_redemption(db,u.id,redemption_id))

@app.post('/api/redemptions/{redemption_id}/refund')
def refund_my_redemption(redemption_id:int,u:User=Depends(require_role('resident')),db:Session=Depends(get_db)):
    row=owned_redemption(db,u.id,redemption_id)
    if row.status=='PROCESSING':
        process_pending(db,limit=1,kind='RedemptionCreated',ref_id=row.id)
        db.refresh(row)
    result=refund_redemption(db,u.id,redemption_id)
    db.refresh(u)
    return {'redemption':serial_redemption(result),'balance':u.balance}

@app.get('/api/merchant/products')
def merchant_products(u:User=Depends(require_role('merchant')),db:Session=Depends(get_db)):
    return [serial_product(p) for p in db.scalars(select(Product).where(Product.merchant_id==u.id).order_by(Product.id.desc())).all()]

@app.get('/api/merchant/categories')
def merchant_categories(u:User=Depends(require_role('merchant')),db:Session=Depends(get_db)):
    rows=db.scalars(select(MerchantCategory).where(MerchantCategory.merchant_id==u.id)
                    .order_by(MerchantCategory.name,MerchantCategory.id)).all()
    return [{'id':row.id,'name':row.name} for row in rows]

@app.post('/api/merchant/categories',status_code=201)
def add_category(payload:CategoryIn,u:User=Depends(require_role('merchant')),db:Session=Depends(get_db)):
    category=MerchantCategory(merchant_id=u.id,name=payload.name)
    db.add(category)
    commit_unique(db,'该品类已存在')
    return {'id':category.id,'name':category.name}

def find_category(db:Session,merchant_id:int,name:str):
    return db.scalar(select(MerchantCategory).where(
        MerchantCategory.merchant_id==merchant_id,MerchantCategory.name==name))

@app.post('/api/merchant/products',status_code=201)
def add_product(payload:ProductIn,u:User=Depends(require_role('merchant')),db:Session=Depends(get_db)):
    data=payload.model_dump()
    opening=data.pop('stock')
    category=find_category(db,u.id,data['category'])
    if category:
        data['category']=category.name
    p=Product(merchant_id=u.id,stock=0,**data);db.add(p);db.flush()
    if opening:
        adjust_inventory(db,p.id,opening,'OPENING',f'product-{p.id}','商品初始库存',p.id)
    if category is None:
        db.add(MerchantCategory(merchant_id=u.id,name=p.category))
    commit_unique(db,'品类已由其他操作创建，请重试')
    db.refresh(p)
    return serial_product(p)

@app.patch('/api/merchant/products/{product_id}')
def update_product(product_id:int,payload:ProductUpdateIn,
                   u:User=Depends(require_role('merchant')),db:Session=Depends(get_db)):
    p=db.get(Product,product_id)
    if not p or p.merchant_id!=u.id:raise HTTPException(status_code=404,detail='商品不存在')
    changes=payload.model_dump(exclude_unset=True)
    if not changes or any(value is None for value in changes.values()):
        raise HTTPException(status_code=422,detail='请填写有效的商品字段')
    if 'category' in changes:
        category=find_category(db,u.id,changes['category'])
        if category:
            changes['category']=category.name
        else:
            db.add(MerchantCategory(merchant_id=u.id,name=changes['category']))
    for key,value in changes.items():setattr(p,key,value)
    commit_unique(db,'品类已由其他操作创建，请重试')
    db.refresh(p)
    return serial_product(p)

@app.post('/api/merchant/products/{product_id}/inventory')
def change_inventory(product_id:int,payload:InventoryAdjustIn,
                     u:User=Depends(require_role('merchant')),db:Session=Depends(get_db)):
    p=db.get(Product,product_id)
    if not p or p.merchant_id!=u.id:raise HTTPException(status_code=404,detail='商品不存在')
    movement=adjust_inventory(db,product_id,payload.quantity,'ADJUSTMENT',payload.operation_id,payload.note)
    db.commit();db.refresh(p)
    return {'product':serial_product(p),'movement':serial_inventory_movement(movement)}

@app.get('/api/merchant/products/{product_id}/inventory')
def inventory_history(product_id:int,limit:int=Query(default=100,ge=1,le=200),
                      u:User=Depends(require_role('merchant')),db:Session=Depends(get_db)):
    p=db.get(Product,product_id)
    if not p or p.merchant_id!=u.id:raise HTTPException(status_code=404,detail='商品不存在')
    rows=db.scalars(select(InventoryMovement).where(InventoryMovement.product_id==product_id)
                    .order_by(InventoryMovement.id.desc()).limit(limit)).all()
    return {'product':serial_product(p),'movements':[serial_inventory_movement(x) for x in rows]}

@app.get('/api/admin/merchants')
def admin_merchants(u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    return merchant_directory(db,enabled_only=False)

@app.get('/api/admin/merchant-applications')
def merchant_applications(u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    rows=db.scalars(select(MerchantApplication).where(MerchantApplication.status=='PENDING')
                    .order_by(MerchantApplication.id)).all()
    return [{'id':row.id,'username':row.username,'display_name':row.display_name,
             'contact_name':row.contact_name,'contact':row.contact,'created_at':row.created_at.isoformat()+'Z'}
            for row in rows]

@app.patch('/api/admin/merchant-applications/{application_id}')
def review_merchant(application_id:int,payload:MerchantReviewIn,
                    u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    application=db.get(MerchantApplication,application_id)
    if application is None:
        raise HTTPException(status_code=404,detail='商户申请不存在')
    if application.status==payload.decision:
        return {'id':application.id,'status':application.status}
    password_hash=application.password_hash
    changes={'status':payload.decision,'pending_username':None,'reviewed_at':utcnow(),'reviewed_by':u.id}
    if payload.decision=='APPROVED':
        changes['password_hash']=None
    updated=db.execute(update(MerchantApplication).where(
        MerchantApplication.id==application_id,MerchantApplication.status=='PENDING').values(**changes))
    if updated.rowcount!=1:
        db.rollback()
        if db.get(MerchantApplication,application_id).status==payload.decision:
            return {'id':application_id,'status':payload.decision}
        raise HTTPException(status_code=409,detail='该申请已审核')
    if payload.decision=='APPROVED':
        db.add(User(username=application.username,display_name=application.display_name,
                    password_hash=password_hash,role='merchant'))
    commit_unique(db,'用户名已被使用，无法通过该申请')
    return {'id':application_id,'status':payload.decision}

@app.post('/api/admin/merchants',status_code=201)
def add_merchant(payload:MerchantCreateIn,u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    merchant=User(username=payload.username,display_name=payload.display_name,
                  password_hash=hash_password(payload.password),role='merchant')
    db.add(merchant)
    commit_unique(db,'用户名已存在')
    db.refresh(merchant)
    return serial_user(merchant)

@app.get('/api/admin/accounts')
def admin_accounts(role:ManagedRole|None=None,username:str=Query(default='',max_length=48),enabled:bool|None=None,
                   u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    q=select(User).where(User.role.in_(('resident','merchant')))
    if role:
        q=q.where(User.role==role)
    if username.strip():
        q=q.where(User.username.icontains(username.strip(),autoescape=True))
    if enabled is not None:
        q=q.where(User.enabled==enabled)
    return [serial_user(account) for account in db.scalars(q.order_by(User.username,User.id))]

def managed_account(db:Session,account_id:int):
    account=db.scalar(select(User).where(User.id==account_id,User.role.in_(('resident','merchant'))))
    if account is None:
        raise HTTPException(status_code=404,detail='账号不存在')
    return account

@app.patch('/api/admin/accounts/{account_id}')
def update_account(account_id:int,payload:AccountUpdateIn,
                   u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    account=managed_account(db,account_id)
    changes=payload.model_dump(exclude_unset=True)
    if not changes or any(value is None for value in changes.values()):
        raise HTTPException(status_code=422,detail='请填写有效的账号字段')
    if account.role=='resident':
        if 'display_name' in changes:
            raise HTTPException(status_code=422,detail='居民使用用户名作为显示名称')
        if 'username' in changes:
            changes['display_name']=changes['username']
    statement=update(User).where(User.id==account.id)
    if 'enabled' in changes:
        version=User.session_version+case((User.enabled!=changes['enabled'],1),else_=0)
        # MySQL evaluates UPDATE assignments from left to right.
        statement=statement.ordered_values((User.session_version,version),*changes.items())
    else:
        statement=statement.values(**changes)
    try:
        db.execute(statement)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409,detail='用户名已存在') from exc
    db.commit()
    db.refresh(account)
    return serial_user(account)

@app.post('/api/admin/accounts/{account_id}/reset-password')
def reset_account_password(account_id:int,payload:PasswordResetIn,
                           u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    account=managed_account(db,account_id)
    db.execute(update(User).where(User.id==account.id).values(
        password_hash=hash_password(payload.password),session_version=User.session_version+1))
    db.commit()
    return {'ok':True}

@app.get('/api/merchant/orders')
def merchant_orders(u:User=Depends(require_role('merchant')),db:Session=Depends(get_db)):
    rows=db.execute(select(Redemption,Settlement).join(Settlement,Settlement.redemption_id==Redemption.id).where(Settlement.merchant_id==u.id).order_by(Redemption.id.desc())).all()
    return [{'redemption':serial_redemption(r),'settlement':serial_settlement(s),
             'settlement_status':s.status} for r,s in rows]

@app.post('/api/merchant/orders/{redemption_id}/fulfill')
def fulfill(redemption_id:int,u:User=Depends(require_role('merchant')),db:Session=Depends(get_db)):
    r=fulfill_redemption(db,u.id,redemption_id)
    return {'ok':True,'status':r.status,'fulfilled_at':r.fulfilled_at.isoformat()+'Z' if r.fulfilled_at else None}

@app.get('/api/admin/stats')
def platform_stats(u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    summary=stats(db)
    summary.update(users=db.scalar(select(func.count()).select_from(User).where(User.role=='resident')) or 0,
                   pending_events=db.scalar(select(func.count()).select_from(OutboxEvent).where(OutboxEvent.state=='PENDING')) or 0,
                   failed_events=db.scalar(select(func.count()).select_from(OutboxEvent).where(
                       OutboxEvent.state=='PENDING',OutboxEvent.attempts>0)) or 0)
    return summary

@app.get('/api/admin/analytics')
def admin_analytics(u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    bj=timezone(timedelta(hours=8))
    today_bj=utcnow().replace(tzinfo=timezone.utc).astimezone(bj).date()
    days=[today_bj-timedelta(days=offset) for offset in range(6,-1,-1)]
    window_start=datetime.combine(days[0],time.min,bj).astimezone(timezone.utc).replace(tzinfo=None)
    buckets={d:{'date':d.strftime('%m/%d'),'trips':0,'saved_g':0,'points':0,'redemptions':0} for d in days}

    recent_trips=db.execute(
        select(Trip.created_at,Trip.saved_g,Trip.points)
        .where(Trip.status=='AWARDED',Trip.created_at>=window_start)
    ).all()
    for created_at,saved_g,pts in recent_trips:
        day=created_at.replace(tzinfo=timezone.utc).astimezone(bj).date()
        if day in buckets:
            buckets[day]['trips']+=1
            buckets[day]['saved_g']+=int(saved_g or 0)
            buckets[day]['points']+=int(pts or 0)

    recent_orders=db.scalars(select(Redemption.created_at).where(Redemption.created_at>=window_start)).all()
    for created_at in recent_orders:
        day=created_at.replace(tzinfo=timezone.utc).astimezone(bj).date()
        if day in buckets:
            buckets[day]['redemptions']+=1

    daily_trend=[{
        'date':buckets[d]['date'],
        'trips':buckets[d]['trips'],
        'saved_kg':round(buckets[d]['saved_g']/1000,2),
        'points':buckets[d]['points'],
        'redemptions':buckets[d]['redemptions'],
    } for d in days]

    mode_labels={'bus':'公交','metro':'地铁','bike':'骑行','walk':'步行'}
    mode_rows=db.execute(
        select(Trip.mode,func.count(),func.coalesce(func.sum(Trip.distance_m),0),func.coalesce(func.sum(Trip.saved_g),0))
        .where(Trip.status=='AWARDED').group_by(Trip.mode)
    ).all()
    mode_map={m:(int(cnt),int(dist),int(sg)) for m,cnt,dist,sg in mode_rows}
    mode_breakdown=[{
        'mode':m,
        'label':label,
        'trips':mode_map.get(m,(0,0,0))[0],
        'distance_km':round(mode_map.get(m,(0,0,0))[1]/1000,1),
        'saved_kg':round(mode_map.get(m,(0,0,0))[2]/1000,2),
    } for m,label in mode_labels.items()]

    cat_rows=db.execute(
        select(Product.category,func.count(),func.coalesce(func.sum(Product.stock),0))
        .where(Product.active.is_(True))
        .group_by(Product.category)
        .order_by(func.count().desc(),func.sum(Product.stock).desc(),Product.category)
    ).all()
    category_distribution=[{'category':cat,'products':int(cnt),'stock':int(stk)} for cat,cnt,stk in cat_rows]

    total_distance_m=db.scalar(select(func.coalesce(func.sum(Trip.distance_m),0)).where(Trip.status=='AWARDED')) or 0
    active_products=db.scalar(select(func.count()).select_from(Product).where(Product.active.is_(True))) or 0
    return {
        'daily_trend':daily_trend,
        'mode_breakdown':mode_breakdown,
        'category_distribution':category_distribution,
        'total_distance_km':round(int(total_distance_m)/1000,1),
        'active_products':int(active_products),
    }

@app.get('/api/admin/events')
def admin_events(state:EventState='all',limit:int=Query(default=100,ge=1,le=200),
                 u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    q=select(OutboxEvent)
    if state=='pending':
        q=q.where(OutboxEvent.state=='PENDING',OutboxEvent.attempts==0)
    elif state=='failed':
        q=q.where(OutboxEvent.state=='PENDING',OutboxEvent.attempts>0)
    elif state=='done':
        q=q.where(OutboxEvent.state=='DONE')
    rows=db.scalars(q.order_by(OutboxEvent.id.desc()).limit(limit)).all()
    return [{'id':row.id,'kind':row.kind,'reference_id':row.ref_id,'state':row.state,
             'attempts':row.attempts,'error':row.error,
             'created_at':row.created_at.isoformat()+'Z'} for row in rows]

@app.get('/api/admin/settlements')
def settlements(u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    rows=db.scalars(select(Settlement).order_by(Settlement.redemption_id.desc())).all()
    return [serial_settlement(s) for s in rows]

@app.post('/api/admin/settlements/{redemption_id}/settle')
def settle(redemption_id:int,u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    s=settle_redemption(db,redemption_id)
    return {'ok':True,'status':s.status,'settled_at':s.settled_at.isoformat()+'Z' if s.settled_at else None}

@app.post('/api/admin/events/process')
def process_events(u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    return {'processed':process_pending(db)}

# ---- Human customer support. All data are stored in SQLite/MySQL. ----
def _ticket_data(db:Session, ticket:SupportTicket):
    customer=db.get(User,ticket.user_id)
    return {'id':ticket.id,'user_id':ticket.user_id,'customer_name':account_name(customer) if customer else '未知用户',
            'category':ticket.category,'subject':ticket.subject,'status':ticket.status,
            'created_at':ticket.created_at.isoformat()+'Z',
            'updated_at':ticket.updated_at.isoformat()+'Z'}

def _get_ticket(db:Session,ticket_id:int,u:User):
    ticket=db.get(SupportTicket,ticket_id)
    if not ticket or (u.role!='admin' and ticket.user_id!=u.id):
        raise HTTPException(status_code=404,detail='工单不存在')
    return ticket

@app.get('/api/support/tickets')
def list_support_tickets(u:User=Depends(current_user),db:Session=Depends(get_db)):
    q=select(SupportTicket)
    if u.role!='admin':q=q.where(SupportTicket.user_id==u.id)
    rows=db.scalars(q.order_by(SupportTicket.updated_at.desc(),SupportTicket.id.desc()).limit(100)).all()
    return [_ticket_data(db,t) for t in rows]

@app.post('/api/support/tickets',status_code=201)
def open_support_ticket(payload:TicketCreateIn,u:User=Depends(require_role('resident','merchant')),db:Session=Depends(get_db)):
    t=SupportTicket(user_id=u.id,subject=payload.subject.strip(),category=payload.category,status='OPEN')
    m=SupportMessage(ticket_id=0,sender_id=u.id,content=payload.content.strip())
    if not t.subject or not m.content:
        raise HTTPException(status_code=422,detail='标题和内容不能为空')
    db.add(t);db.flush();m.ticket_id=t.id;db.add(m);db.commit();db.refresh(t)
    return _ticket_data(db,t)

@app.get('/api/support/tickets/{ticket_id}')
def support_ticket_detail(ticket_id:int,u:User=Depends(current_user),db:Session=Depends(get_db)):
    t=_get_ticket(db,ticket_id,u)
    rows=db.scalars(select(SupportMessage).where(SupportMessage.ticket_id==t.id).order_by(SupportMessage.id).limit(200)).all()
    messages=[]
    for msg in rows:
        author=db.get(User,msg.sender_id)
        messages.append({'id':msg.id,'sender_role':author.role if author else 'unknown',
                         'sender_name':account_name(author) if author else '未知用户','sender_id':msg.sender_id,
                         'content':msg.content,'created_at':msg.created_at.isoformat()+'Z'})
    return {'ticket':_ticket_data(db,t),'messages':messages}

@app.post('/api/support/tickets/{ticket_id}/messages',status_code=201)
def support_reply(ticket_id:int,payload:TicketMessageIn,u:User=Depends(current_user),db:Session=Depends(get_db)):
    t=_get_ticket(db,ticket_id,u)
    if not payload.content.strip():raise HTTPException(status_code=422,detail='回复不能为空')
    t.status='IN_PROGRESS' if u.role=='admin' else 'OPEN'
    t.updated_at=utcnow()
    db.add(SupportMessage(ticket_id=t.id,sender_id=u.id,content=payload.content.strip()))
    db.commit()
    return {'ok':True,'status':t.status}

@app.post('/api/support/tickets/{ticket_id}/ai-draft')
async def support_ai_draft(ticket_id:int,u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    return await draft_ticket_reply(db,_get_ticket(db,ticket_id,u))

@app.patch('/api/support/tickets/{ticket_id}/status')
def set_support_status(ticket_id:int,payload:TicketStatusIn,u:User=Depends(require_role('admin')),db:Session=Depends(get_db)):
    t=_get_ticket(db,ticket_id,u)
    t.status=payload.status;t.updated_at=utcnow();db.commit()
    return {'ok':True,'status':t.status}

# ---- Real LLM invocation is opt-in; never silently invent AI responses. ----
@app.get('/api/assistant/config')
def assistant_config(u:User=Depends(current_user)):
    return configuration()

@app.post('/api/assistant/chat')
async def assistant_chat(payload:AssistantChatIn,u:User=Depends(current_user),db:Session=Depends(get_db)):
    message=payload.message.strip()
    if not message:raise HTTPException(status_code=422,detail='问题不能为空')
    topics=personal_stats_topics(message)
    if topics:
        return personal_stats(db,u,message,topics)
    return await query_model(message,[x.model_dump() for x in payload.history])

FRONTEND=Path(__file__).resolve().parents[1]/'frontend'/'dist'
app.mount('/assets',StaticFiles(directory=FRONTEND/'assets',check_dir=False),name='assets')

def index():
    page=FRONTEND/'index.html'
    if not page.is_file():
        raise HTTPException(status_code=503,detail='请先构建前端：npm --prefix frontend run build')
    return FileResponse(page,headers={'Cache-Control':'no-cache'})

app.add_api_route('/',index,methods=['GET'],include_in_schema=False)
for page in ('login','dashboard','journey','mall','wallet','orders',
             'merchant','merchant-products','merchant-inventory','merchant-orders','merchant-settlements',
             'admin','admin-merchants','admin-settlements','admin-rules','admin-events','accounts',
             'support','assistant','profile'):
    app.add_api_route(f'/{page}',index,methods=['GET'],include_in_schema=False)
