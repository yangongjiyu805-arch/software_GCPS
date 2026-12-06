# 第2项功能测试：绿色出行与减排计算

- 负责成员：Kai；执行方式：AI 辅助编写及运行自动化测试，待成员人工复核。
- 执行日期：2026-12-06（UTC）。
- 测试业务代码基线：`9aa2bf2e348838818b0cb276d836a9333cf3f07e`。
- 测试环境：Linux、Python 3.12.16、pytest 9.2.0、SQLAlchemy 2.1.10、FastAPI TestClient；使用 `tests/conftest.py` 配置的隔离临时 SQLite 数据库和演示测试数据，不连接生产数据库。

## 测试记录

| 编号 | 测试函数 | 输入/操作 | 预期结果 | 实际观察结果（断言核验） | 结论 |
| --- | --- | --- | --- | --- | --- |
| 1 | `test_calculation_boundaries` | 公交10km、地铁10km、骑行5km、步行0.01km，及非法距离/方式 | 正确计算减排克数和积分；非法数据拒绝 | 分别得到1100g/11分、1400g/14分、900g/9分、1g/0分；非法值拒绝 | 通过 |
| 2 | `test_server_carbon_calculation_contract` | 四种合法方式各10km；非法方式car | 减排和积分预览符合规则；非法方式400 | 公交1100g、地铁1400g、骑行/步行1800g；积分分别11/14/18/18；非法方式400 | 通过 |
| 3 | `test_trip_awards_and_ledger` | 公交10km行程 | 行程入账，减排1.1kg、积分11、余额11 | AWARDED；减排、积分、余额、流水均符合 | 通过 |
| 4 | `test_trip_validation` | 非法交通方式及0、超上限距离 | 参数错误400或422 | 四组数据均被拒绝 | 通过 |
| 5 | `test_trip_idempotency_and_conflict` | 重复提交相同行程编号；同编号内容变化 | 同一行程只入账一次，内容冲突409 | 余额保持11，记录1条，冲突409 | 通过 |
| 6 | `test_rules_endpoint_exposes_active_versioned_rule` | 读取现行排放规则 | 返回活动版本、基线、各方式因子及积分系数 | 返回版本2026.1，基线180g/km，10分/kg，公交70/地铁40/骑行0/步行0 | 通过 |
| 7 | `test_trip_places_persist_without_changing_rewards_and_retries` | 骑行5km，填写起点终点 | 文本规范化并持久化，奖励9分，历史及详情一致 | 起终点保存，查询一致，重试不重复入账，余额9 | 通过 |
| 8 | `test_optional_trip_places_validation_and_legacy_compatibility` | 缺省地点、合法及非法地点、旧格式记录 | 输入校验生效，合法旧数据可查询 | 非法值422；合法场景提交成功；旧记录兼容 | 通过 |
| 9 | `test_trip_history_filters_names_literal_search_and_local_dates` | 按本地日期、方式、状态及名称筛选历史 | 正确匹配指定行程；无匹配返回空；非法筛选422 | 筛选记录数、字面搜索和日期边界符合预期 | 通过 |
| 10 | `test_trip_persists_rule_snapshot_and_provenance` | 公交12.50km，模拟来源及参考编号 | 保存规则版本、计算快照、证据引用及减排量 | 版本2026.1，减排1375g，来源及引用一致 | 通过 |
| 11 | `test_custom_trip_name_validation_preserves_balance` | 空白/超长/类型错误名称及合法名称 | 非法名称拒绝且不改变余额；合法名称可提交 | 非法名称422，非法方式400，余额保持0，合法名称200 | 通过 |

## 执行命令与结果

进入 `green-commute`，安装 `requirements-dev.txt`，执行：

```bash
python -m pytest -p no:cacheprovider -v --tb=short \
  tests/test_api.py::test_calculation_boundaries \
  tests/test_api.py::test_server_carbon_calculation_contract \
  tests/test_api.py::test_trip_awards_and_ledger \
  tests/test_api.py::test_trip_validation \
  tests/test_api.py::test_trip_idempotency_and_conflict \
  tests/test_mobility.py::test_rules_endpoint_exposes_active_versioned_rule \
  tests/test_mobility.py::test_trip_places_persist_without_changing_rewards_and_retries \
  tests/test_mobility.py::test_optional_trip_places_validation_and_legacy_compatibility \
  tests/test_mobility.py::test_trip_history_filters_names_literal_search_and_local_dates \
  tests/test_mobility.py::test_trip_persists_rule_snapshot_and_provenance \
  tests/test_mobility.py::test_custom_trip_name_validation_preserves_balance
```

本轮运行结果：**11 passed, 2 warnings（4.71 秒）**，退出码0。警告分别为 anyio 的 pytest API 弃用提醒及 Starlette TestClient 的 httpx 弃用提醒，未发生失败断言。

## 问题及待复核事项

本次验证后端计算和业务接口；浏览器中的交通方式选择控件、预览样式及规则版本展示仍需人工界面复核。行程与排放因子为教学模拟数据，不代表真实碳核证。
