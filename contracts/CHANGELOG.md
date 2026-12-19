# Contracts Changelog

本文件记录共享 API 契约的版本变更。版本号遵循语义化版本思路，契约的破坏性变更需升大版本并在此说明。

## [v1] - 2026-12-14

### Added
- 新增麦秆画定制契约 `customization-v1`，覆盖三类接口：
  - **定制选项（user）**：`getProductOptions`、`getProductOptionsByCategory`、`getProductOptionById`
  - **订单（user）**：`getUserWheatStrawOrders`、`getWheatStrawOrderDetail`、`createWheatStrawCheckout`
  - **订单管理（admin）**：`getAllWheatStrawOrders`、`updateOrderStatus`、`updateShippingInfo`、`updateAdminNote`
- 定义共享数据模型：`ProductOption`、`SelectedOption`、`WheatStrawOrder`。
- 统一响应约定：成功 `{ success: true, data }`，失败 `{ success: false, error }`。

### Notes
- 接口以 Next.js Server Actions 形式暴露，不提供公开 HTTP 路由。
- 金额字段单位为分（cents），币种默认 `USD`。
- 订单状态枚举：`pending`、`paid`、`in_production`、`shipped`、`completed`、`cancelled`。
