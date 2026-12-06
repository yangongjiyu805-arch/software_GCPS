# 第1项功能测试：注册登录与个人中心

- 负责成员：Kai；执行方式：AI 辅助编写及运行自动化测试，待成员人工复核。
- 执行日期：2026-12-06（UTC）。
- 测试业务代码基线：`9aa2bf2e348838818b0cb276d836a9333cf3f07e`。
- 测试环境：Linux、Python 3.12.16、pytest 9.2.0、SQLAlchemy 2.1.10、FastAPI TestClient；使用 `tests/conftest.py` 配置的隔离临时 SQLite 数据库和演示测试数据，不连接生产数据库。

## 测试记录

| 编号 | 测试函数 | 输入/操作 | 预期结果 | 实际观察结果（断言核验） | 结论 |
| --- | --- | --- | --- | --- | --- |
| 1 | `test_1_password_registration_and_profile` | 新居民用户名和有效测试密码 | 注册201；登录成功；个人中心显示本人用户名、居民角色、初始积分0；再次登录仍为同一账号 | 201；个人接口200；用户名、角色、余额及再次登录账号ID均符合预期 | 通过 |
| 2 | `test_login_wrong_credentials` | 居民账号与错误密码；未登录查询个人信息 | 拒绝登录及未登录个人信息查询（401） | 两项均返回401 | 通过 |
| 3 | `test_register_role_and_duplicate_username` | 新用户名、重复用户名、过短用户名 | 新账号201且为居民，重复409，过短422 | 201/409/422，角色和令牌类型一致 | 通过 |
| 4 | `test_login_input_contract_matches_registration` | 过短用户名、超长密码 | 输入校验拒绝（422） | 两项均返回422 | 通过 |
| 5 | `test_email_register_then_existing_email_login` | 混合大小写及空格的模拟邮箱、模拟验证码 | 邮箱规范化注册201；获取新验证码后登录200 | 注册及登录成功，邮箱规范化，保持单一用户记录 | 通过 |
| 6 | `test_unregistered_email_login_requires_email_registration` | 未注册模拟邮箱、验证码、重复注册 | 未注册登录404；注册201；重复注册409 | 404/201/409符合预期 | 通过 |
| 7 | `test_email_validation` | 无效邮箱及验证码格式 | 拒绝（422） | 两项均返回422 | 通过 |

## 执行命令与结果

进入 `green-commute`，安装 `requirements-dev.txt`，执行：

```bash
python -m pytest -p no:cacheprovider -v --tb=short \
  tests/test_functional_1.py \
  tests/test_api.py::test_login_wrong_credentials \
  tests/test_api.py::test_register_role_and_duplicate_username \
  tests/test_api.py::test_login_input_contract_matches_registration \
  tests/test_email_auth.py::test_email_register_then_existing_email_login \
  tests/test_email_auth.py::test_unregistered_email_login_requires_email_registration \
  tests/test_email_auth.py::test_email_validation
```

本轮运行结果：**7 passed, 2 warnings（2.65 秒）**，退出码0。警告分别为 anyio 的 pytest API 弃用提醒及 Starlette TestClient 的 httpx 弃用提醒，未发生失败断言。

## 问题及待复核事项

邮箱发送通过测试替身采集验证码，未调用真实 SMTP；浏览器的退出按钮、个人中心布局和积分趋势图视觉展示待人工复核。首次新增测试曾错误假设居民注册支持独立显示昵称；核对当前 RegisterIn 与界面后，按用户名作为居民显示名的实际接口契约修正用例并重新运行，最终7项通过；没有修改业务代码。
