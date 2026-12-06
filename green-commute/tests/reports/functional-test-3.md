# 第3项功能测试：积分账本查询

- 负责成员：Kai；执行方式：AI 辅助编写及运行自动化测试，待成员人工复核。
- 执行日期：2026-12-06（UTC）。
- 测试业务代码基线：`9aa2bf2e348838818b0cb276d836a9333cf3f07e`。
- 测试环境：Linux、Python 3.12.16、pytest 9.2.0、SQLAlchemy 2.1.10、FastAPI TestClient；使用 `tests/conftest.py` 配置的隔离临时 SQLite 数据库和演示测试数据，不连接生产数据库。

## 测试记录

| 编号 | 测试函数 | 输入/操作 | 预期结果 | 实际观察结果（断言核验） | 结论 |
| --- | --- | --- | --- | --- | --- |
| 1 | `test_3_wallet_empty_and_filter_reset_query` | 空账本；提交公交10km；筛选2000-01-01支出；恢复全部查询 | 空结果不影响余额；重置查询恢复1条收入记录 | 初始0分且无流水；筛选为空但余额11；恢复全部后返回1条+11分记录 | 通过 |
| 2 | `test_wallet_summary_snapshots_and_cursor_pagination` | 公交30km获得33分；兑换12分；每页1条 | 余额21、累计收入33、支出12；分页不重复 | 余额21，收入33，支出12，流水两条；分页-12/+33，汇总一致 | 通过 |
| 3 | `test_zero_point_trip_does_not_create_fake_ledger_entry` | 步行0.01km | 行程入账但不生成虚假积分流水，余额0 | 行程AWARDED；余额0、流水0条、核验一致 | 通过 |
| 4 | `test_wallet_filters_local_days_and_directions_before_pagination` | 跨日期收入/兑换/退款流水，Asia/Shanghai日期与收支筛选 | 按本地日期和收支筛选后分页，汇总仍为全账本 | 收入分页返回退款/行程，支出返回兑换；余额44、收入56、支出12，非法日期/时区422 | 通过 |

## 执行命令与结果

进入 `green-commute`，安装 `requirements-dev.txt`，执行：

```bash
python -m pytest -p no:cacheprovider -v --tb=short \
  tests/test_functional_3.py \
  tests/test_api.py::test_wallet_summary_snapshots_and_cursor_pagination \
  tests/test_api.py::test_zero_point_trip_does_not_create_fake_ledger_entry \
  tests/test_accounts_and_filters.py::test_wallet_filters_local_days_and_directions_before_pagination
```

本轮运行结果：**4 passed, 2 warnings（2.32 秒）**，退出码0。警告分别为 anyio 的 pytest API 弃用提醒及 Starlette TestClient 的 httpx 弃用提醒，未发生失败断言。

## 问题及待复核事项

重置测试验证恢复默认查询参数后的 API 结果；真实页面重置按钮、分页按钮和空状态文案的人工操作及视觉效果未执行。兑换/退款仅作为生成账本流水的测试前置。
