# Liquidity Customer App — Node.js Backend (Project 3 of 3)

This is the **3rd Node.js project** in the Liquidity platform — the backend
for the **customer-facing mobile app** (the one shown at
`checkout.liquiditybars.com`).

It is a **direct port of the original PHP `Api.php`** (CodeIgniter), with
identical endpoint paths and identical JSON response shape, so the existing
React Native / web mobile-app frontend keeps working without any change.

## How it fits with the other two projects

| Project                              | Port | Audience           | DB collections used |
|--------------------------------------|------|--------------------|---------------------|
| `liquidity-backend-nodejs`           | 8001 | Super-admin panel  | shared `sql_*` + app collections |
| `liquidity-outlet-backend-nodejs`    | 8002 | Outlet-admin panel | shared `sql_*` + app collections |
| **`liquidity-app-backend`** *(this)* | 8003 | End customers (App)| shared `sql_*` collections |

All three connect to the **same MongoDB Atlas cluster / same `liquidity_db`**,
so a row inserted by the customer app (e.g. `orders`) is visible to the
super-admin and outlet panels immediately — exactly like the original PHP
+ MySQL setup.

## Endpoints implemented (all under `/api`)

Every public function from the original `Api.php` has a matching route here:

**Auth & profile**
`userRegistration`, `verifyUser`, `userLogin`, `loginWithOtp`,
`otpVerification`, `forgetPassword`, `updateProfile`, `updateMyProfile`,
`updatePassword`, `delete_account/:id`

**Catalog**
`fetchCategories`, `fetchCategoriesByShop/:shop_id`, `fetchSubCategories[/:category_id]`,
`fetchHomePageData`, `fetchCities`, `fetchBanners`, `fetchEvents`,
`fetchShops[/:city_id]`, `fetchShopsByType/:is_fixed`, `getShopDetails/:shop_id`,
`fetchProducts/:sub_category_id/:shop_id`, `fetchProductsNew/:user_id/:sub_category_id/:shop_id`,
`fetchProductsForGuestUser/:sub_category_id/:shop_id`,
`fetchFoodProducts/:category_id/:shop_id`, `fetchOtherProducts/:sub_category_id/:shop_id`,
`fetchOtherProductsByCategory/:category_id/:shop_id/:user_id`,
`fetchAllProducts/:shop_id`, `fetchMistures/:shop_id`,
`filterShops`, `getAllDataForSearch`, `getSearchProducts`,
`restaurantTimeSlots`, `searchRestaurantForTableBooking`,
`categoryWiseShops/:id`, `categoryWiseVaultShops/:id`, `productWiseDailyPrices/:id`

**Cart (user)**
`addToCart`, `getCartDetails`, `getCartDetailsForUser`, `deleteFromCart/:id`,
`updateCartData`, `clearCart/:device_id`, `clearCartForUser/:user_id`,
`addMultipleCartItems`, `compareProduct`

**Cart (temp / device)**
`addToTempCart`, `getTempCartDetailsForUser`, `deleteFromTempCart/:id`,
`updateTempCartData`, `transferFromTempCart`, `clearTempCart/:device_id`,
`addMultipleTempCartItems`

**Orders**
`createOrder`, `orderList/:user_id`, `orderDetails/:order_id`, `cancelOrder`,
`checkCancellationCharge/:id`, `deleteOrderHistory/:id`, `checkOrderStatus/:id`,
`reOrder/:order_id`, `myRecenntOrdersShopWise/:user_id/:shop_id`,
`updateOutletReceivablePayment/:shop_id`

**Vault**
`fetchVaultCategories`, `fetchVaultProducts[/:sub_category_id]`,
`fetchVaultProductPrices/:product_id`, `addToVaultCart`, `deleteFromVaultCart/:id`,
`fetchVaultCartItems`, `fetchVaultShops[/:vault_category_id]`,
`createVaultOrder`, `getVaultOrderList/:user_id`, `fetchVaultOrderDetails/:order_id`,
`renewVault`, `fetchUserVaultItems/:user_id`, `fetchVaultUserRedeems/:user_id`,
`redeemItemFromVault`, `deleteVaultHistory/:id`

**Wallet**
`add_wallet_balance`, `fetch_wallet_balance/:user_id`, `stripePaymentSubmit`

**Favourites / Watchlist / Search**
`addToFavourite`, `removeFromFavourite/:product_id/:user_id`, `favouriteList/:user_id`,
`addToWatchList`, `removeFromWatchList/:store_id/:user_id`, `viewWatchList/:user_id`,
`watchListPrice`, `searchData`, `getUserSearchHistory/:user_id`, `deleteSearchData/:id`

**Dashboards**
`fetchDashboardDataForUsers/:user_id`, `fetchDashboardDataForTempUsers`,
`fetchDashboardDataForGuestUser`

**Notifications**
`notificationList/:user_id`, `userNotificationList/:user_id`, `readNotification/:user_id`,
`userNotificationCount/:user_id`

**Table booking**
`tableBookingRequests`, `getTableBookingRequests/:user_id`,
`getTableBookingRequestDetails/:id`, `rescheduleTableBooking`,
`cancelTableBooking`, `deleteTableBookingHistory/:id`

**Ambassador / Leads / Contact / Cards**
`requestToBecomeAmbassador`, `fetchAmbassadorData`, `createLeads`, `saveContact`,
`saveCards`, `fetchCards/:user_id`, `deleteCard/:id`

**Tbl orders (table-side ordering)**
`createTblOrder`, `tblOrderList/:device_id`, `tblOrderDetails/:order_id`

**Health**: `GET /api/health`

## Response shape

Identical to the PHP API:

```json
{ "status": "1", "message": "Success", "...payload": "..." }
```

`status: "1"` = success, `status: "0"` = failure.

## Auth

The original PHP API was unauthenticated — it just accepted `user_id` in the
request body. We mirror that to keep 100% backward-compat with the existing
mobile app. **In addition**, `userLogin` and `otpVerification` now also
return a `token` field (JWT signed with `JWT_SECRET`, role `app_user`).
Inter-service callers that want stronger auth can verify the token using the
shared secret.

## Password compatibility

User passwords are hashed using **`md5(plain)`** — exactly like the original
PHP API — so any user already migrated from the MySQL `users` table via the
SQL-mirror sync layer in the super-admin project can log in immediately with
their existing password.

## Square API

The original PHP makes live calls to Square (orders, customers, payments).
For local dev we ship a stub at `src/utils/square.js` that returns synthetic
IDs so order creation completes end-to-end. To enable live Square calls, set
`SQUARE_ENABLED=1` and `SQUARE_TOKEN=<your-token>` in `.env`.

## Setup

```bash
cd /app/liquidity-app-backend
yarn install
yarn seed       # optional — creates demo shop (id 34) + demo user
yarn start      # boots on PORT 8003
```

## Environment variables

```env
PORT=8003
NODE_ENV=development
MONGO_URL=mongodb+srv://...
DB_NAME=liquidity_db
JWT_SECRET=app_jwt_secret_change_in_production
JWT_EXPIRES_IN=30d
ASSET_BASE_URL=http://localhost:8003/uploads
# Optional Square live mode:
# SQUARE_ENABLED=1
# SQUARE_TOKEN=...
```

## Demo credentials (after `yarn seed`)

- Email:    `demo@liquidity.com`
- Password: `demo123`
- Shop id:  `34` (matches the bar code shown on the welcome screen)

## Quick smoke test

```bash
BASE=http://localhost:8003/api

curl -s "$BASE/health"
curl -s -X POST "$BASE/userLogin"   -H 'Content-Type: application/json' \
  -d '{"email":"demo@liquidity.com","password":"demo123"}'
curl -s "$BASE/fetchHomePageData"
curl -s "$BASE/fetchCategoriesByShop/34"
curl -s "$BASE/fetchProductsNew/9001/1/34"
```
