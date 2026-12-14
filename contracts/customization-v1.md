# Customization Contract v1（麦秆画定制）

本契约定义麦秆画定制流程前后端共享的接口约定。所有接口以 **Next.js Server Actions** 形式暴露，不提供公开 HTTP 路由。机器可读的字段定义见 [`customization-v1.yaml`](./customization-v1.yaml)。

## 1. 适用范围

- 定制选项（尺寸 / 画框 / 装裱）的读取。
- 用户提交定制订单并发起 Stripe 结算。
- 管理员查看全部订单、更新订单状态、物流信息与备注。

## 2. 角色与权限

| 角色 | 能力 |
|------|------|
| `user`（已登录用户） | 读取定制选项；查看、创建自己的订单 |
| `admin`（管理员） | 查看全部订单；更新状态、物流、管理员备注 |

## 3. 数据模型

### 3.1 ProductOption（定制选项）

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `id` | string | 是 | 选项唯一标识 |
| `category` | `size` \| `frame` \| `mounting` | 是 | 所属分类 |
| `name` | string | 是 | 英文名称 |
| `nameZh` | string | 是 | 中文名称 |
| `description` | string \| null | 否 | 英文描述 |
| `descriptionZh` | string \| null | 否 | 中文描述 |
| `priceAdjustment` | integer | 是 | 加价（单位：分），在基础价上累加 |
| `sortOrder` | integer | 是 | 分类内排序 |
| `enabled` | boolean | 是 | 是否可选 |

### 3.2 WheatStrawOrder（定制订单）

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | string | 订单 ID |
| `orderNumber` | string | 订单编号，如 `WS1700000000ABCDEF` |
| `userId` | string | 下单用户 ID |
| `status` | `pending` \| `paid` \| `in_production` \| `shipped` \| `completed` \| `cancelled` | 订单状态 |
| `originalImageUrl` | string \| null | 原图 URL |
| `generatedImageUrl` | string | 成品图 URL |
| `prompt` | string \| null | 设计提示词 |
| `sizeOption` | SelectedOption \| null | 所选尺寸 |
| `frameOption` | SelectedOption \| null | 所选画框 |
| `mountingOption` | SelectedOption \| null | 所选装裱 |
| `basePrice` | integer | 基础价（分） |
| `totalPrice` | integer | 总价（分） |
| `currency` | string | 币种，默认 `USD` |
| `recipientName` | string | 收件人姓名 |
| `recipientPhone` | string | 收件人电话 |
| `shippingAddress` | string | 收货地址 |
| `shippingCity` | string | 城市 |
| `shippingProvince` | string | 省份 |
| `shippingPostalCode` | string \| null | 邮编 |
| `shippingCountry` | string | 国家，默认 `CN` |
| `shippingCompany` | string \| null | 物流公司 |
| `trackingNumber` | string \| null | 物流单号 |
| `customerNote` | string \| null | 买家备注 |
| `adminNote` | string \| null | 管理员备注 |
| `createdAt` | date-time | 创建时间 |
| `paidAt` / `inProductionAt` / `shippedAt` / `completedAt` / `cancelledAt` | date-time \| null | 各状态时间戳 |

`SelectedOption` 为精简选项对象：`{ id: string, name: string, nameZh: string }`。

## 4. 接口清单

### 4.1 定制选项（user）

#### `getProductOptions`
获取全部启用选项，按分类分组。

- 入参：无
- 成功响应：
```json
{
  "success": true,
  "data": {
    "size":    [ProductOption],
    "frame":   [ProductOption],
    "mounting": [ProductOption]
  }
}
```

#### `getProductOptionsByCategory`
获取单个分类下的启用选项。

- 入参：`{ "category": "size" | "frame" | "mounting" }`
- 成功响应：`{ "success": true, "data": [ProductOption] }`

#### `getProductOptionById`
按 ID 获取单个选项，未找到返回 `null`。

- 入参：`{ "id": string }`
- 成功响应：`{ "success": true, "data": ProductOption | null }`

### 4.2 订单（user）

#### `getUserWheatStrawOrders`
获取当前用户的订单，按创建时间倒序。

- 入参：无
- 成功响应：`{ "success": true, "data": [WheatStrawOrder] }`

#### `getWheatStrawOrderDetail`
获取当前用户的单个订单详情。

- 入参：`{ "orderId": string }`
- 成功响应：`{ "success": true, "data": WheatStrawOrder }`
- 失败响应：`{ "success": false, "error": "Order not found" | "Failed to fetch order details" }`

#### `createWheatStrawCheckout`
创建待支付订单并生成 Stripe 结算会话，返回跳转支付的 URL。

- 入参：

| 字段 | 类型 | 必填 | 约束 |
|------|------|------|------|
| `imageUrl` | string(uri) | 是 | 成品图 URL |
| `originalImageUrl` | string(uri) | 否 | 原图 URL |
| `prompt` | string | 否 | 提示词 |
| `sizeOptionId` | string | 是 | 尺寸选项 ID |
| `frameOptionId` | string | 是 | 画框选项 ID |
| `mountingOptionId` | string | 是 | 装裱选项 ID |
| `basePrice` | number | 是 | 大于 0 |
| `totalPrice` | number | 是 | 大于 0 |
| `recipientName` | string | 是 | 至少 2 字符 |
| `recipientPhone` | string | 是 | 至少 10 字符 |
| `shippingAddress` | string | 是 | 至少 10 字符 |
| `shippingCity` | string | 是 | 至少 2 字符 |
| `shippingProvince` | string | 是 | 至少 2 字符 |
| `shippingPostalCode` | string | 否 | 邮编 |
| `shippingCountry` | string | 否 | 默认 `CN` |
| `customerNote` | string | 否 | 买家备注 |

- 成功响应：
```json
{
  "success": true,
  "data": {
    "url": "https://checkout.stripe.com/...",
    "id": "cs_test_...",
    "orderId": "...",
    "orderNumber": "WS..."
  }
}
```

### 4.3 订单管理（admin）

#### `getAllWheatStrawOrders`
获取全部订单，可按状态过滤，附带用户信息。

- 入参：`{ "status"?: string }`（`all` 或缺省表示全部）
- 成功响应：`{ "success": true, "data": [WheatStrawOrder & { userName, userEmail }] }`

#### `updateOrderStatus`
更新订单状态，对应时间戳自动写入。

- 入参：`{ "orderId": string, "status": "pending" | "paid" | "in_production" | "shipped" | "completed" | "cancelled" }`
- 成功响应：`{ "success": true }`

#### `updateShippingInfo`
更新物流公司与物流单号。

- 入参：`{ "orderId": string, "shippingCompany": string, "trackingNumber": string }`
- 成功响应：`{ "success": true }`

#### `updateAdminNote`
更新内部管理员备注。

- 入参：`{ "orderId": string, "adminNote": string }`
- 成功响应：`{ "success": true }`

## 5. 通用响应约定

所有 action 统一返回：

- 成功：`{ "success": true, "data": ... }`
- 失败：`{ "success": false, "error": string }`

服务端记录完整错误日志，前端只展示通用错误信息，不泄露敏感细节。

## 6. 对应实现位置

| 契约能力 | 源码位置 |
|----------|----------|
| 定制选项读取 | `src/actions/get-product-options.ts` |
| 用户订单查询 | `src/actions/get-wheat-straw-orders.ts` |
| 创建结算订单 | `src/actions/create-wheat-straw-checkout.ts` |
| 订单管理（状态/物流/备注） | `src/actions/update-wheat-straw-order.ts` |
| 数据模型 | `src/db/schema.ts`（`product_option`、`wheat_straw_order`） |
