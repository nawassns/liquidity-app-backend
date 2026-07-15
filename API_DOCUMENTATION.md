# Liquidity Customer App Backend — Full API Documentation

> **Base URL (local dev):** `http://localhost:8003/api`
> **Health check:**       `GET /api/health`
>
> Companion projects (same MongoDB, same `liquidity_db`):
> - Super-Admin Backend (port 8001) — admin panel APIs
> - Outlet-Admin Backend (port 8002) — per-outlet admin APIs
> - **This project — Customer App Backend (port 8003)** ← end-user mobile app

All responses share the original PHP shape:

```json
{ "status": "1", "message": "...", "...payload": "..." }
```

`status: "1"` = success · `status: "0"` = failure.

Authentication is **optional** (matches the original PHP API). On
`/userLogin` and `/otpVerification` we additionally return a
JWT (`role: "app_user"`) — clients that want to use it can pass
`Authorization: Bearer <token>` on subsequent requests.

---

## Verified live-frontend matches

The live checkout app at `https://checkout.liquiditybars.com` was inspected
and the following calls were observed and verified to work against this
backend:

| Frontend call (checkout.liquiditybars.com)                           | Backend endpoint                       |
|----------------------------------------------------------------------|----------------------------------------|
| `GET  /admin/api/fetchDashboardDataForTempUsers`                     | `GET /api/fetchDashboardDataForTempUsers` |
| `GET  /admin/api/fetchCategoriesByShop/34`                           | `GET /api/fetchCategoriesByShop/:shop_id` |
| `POST /api/addToCart` (form-urlencoded, bulk `cartProductIds[]`...)  | `POST /api/addToCart` (bulk + JSON)    |
| `POST /api/getCart` `{user_id, device_id}`                           | `POST /api/getCart` ✅ added            |
| `POST /api/deleteAllCartItems` `{user_id, device_id}`                | `POST /api/deleteAllCartItems` ✅ added |

---

## 1. Auth & Profile

| Method | Path                          | Body / Params                                               | Notes |
|--------|-------------------------------|-------------------------------------------------------------|-------|
| POST   | `/userRegistration`           | `{name, email, password, mobile, gender?, dob?}`            | OTP auto-set to `123456`, `is_verified=0` |
| POST   | `/verifyUser`                 | `{id, otp}`                                                 | Marks `is_verified=1` |
| POST   | `/userLogin`                  | `{email, password}`                                         | Returns `{user, token}` |
| POST   | `/loginWithOtp`               | `{mobile, email?, name?}`                                   | Creates user if not exists, OTP `123456` |
| POST   | `/otpVerification`            | `{id, otp}`                                                 | Returns `{user, token}` |
| POST   | `/forgetPassword`             | `{email}`                                                   | Sends reset OTP |
| POST   | `/updateProfile`              | `{id, name, mobile, gender?, dob?, image?, referrer_code?}` | First-time profile complete + ₹15 wallet bonus |
| POST   | `/updateMyProfile`            | `{id, name?, mobile?, image?, ...}`                         | Subsequent edits |
| POST   | `/updatePassword`             | `{id, password, new_password}`                              | |
| GET    | `/delete_account/:id`         | path: `id`                                                  | Soft-deletes (`is_deleted=1`) |

Login example:
```
POST /api/userLogin
Body: {"email":"demo@liquidity.com","password":"demo123"}

Response:
{
  "status": "1",
  "message": "You have successfully logged in",
  "user": { "id": 9001, "name": "Demo User", ... },
  "token": "eyJhbGciOi..."
}
```

---

## 2. Catalog (browse)

| Method | Path                                                               | Notes |
|--------|--------------------------------------------------------------------|-------|
| GET    | `/fetchHomePageData`                                               | cities + banners + shops |
| GET    | `/fetchCities`                                                     | |
| GET    | `/fetchBanners`                                                    | |
| GET    | `/fetchEvents`                                                     | |
| GET    | `/fetchCategories`                                                 | |
| GET    | `/fetchSubCategories[/:category_id]`                               | |
| GET    | `/fetchCategoriesByShop/:shop_id`                                  | Categories with **nested products** for the day (today's prices, variations) — used by the live checkout outlet page |
| GET    | `/fetchShops[/:city_id]`                                           | |
| GET    | `/fetchShopsByType/:is_fixed`                                      | `is_fixed=1` for fixed-price bars, `0` for dynamic |
| GET    | `/getShopDetails/:shop_id`                                         | |
| GET    | `/fetchProducts/:sub_category_id/:shop_id`                         | optional `?order_date=YYYY-MM-DD` |
| GET    | `/fetchProductsNew/:user_id/:sub_category_id/:shop_id`             | adds `is_fav`, `quantity`, `choice_of_alcohols`, `choice_of_mixtures` |
| GET    | `/fetchProductsForGuestUser/:sub_category_id/:shop_id`             | |
| GET    | `/fetchFoodProducts/:category_id/:shop_id`                         | |
| GET    | `/fetchOtherProducts/:sub_category_id/:shop_id`                    | |
| GET    | `/fetchOtherProductsByCategory/:category_id/:shop_id/:user_id`     | |
| GET    | `/fetchAllProducts/:shop_id`                                       | |
| GET    | `/fetchMistures/:shop_id`                                          | shortcut for "Mixers" sub-category |
| POST   | `/filterShops`                                                     | `{city_id?, search?, rating?, is_open?}` |
| GET    | `/getAllDataForSearch`                                             | products + shops dump for client search |
| GET POST| `/getSearchProducts`                                              | `{keyword}` |
| GET POST| `/restaurantTimeSlots`                                            | `{shop_id?}` |
| POST   | `/searchRestaurantForTableBooking`                                 | `{search}` |
| GET    | `/categoryWiseShops/:id`                                           | |
| GET    | `/categoryWiseVaultShops/:id`                                      | |
| GET    | `/productWiseDailyPrices/:id`                                      | last 30 days |

---

## 3. Cart

| Method | Path                                  | Body                                                                                                                                         |
|--------|---------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------|
| POST   | `/addToCart`                          | **Two formats supported.** (a) PHP single-item JSON `{user_id, product_id, product_name, price, quantity, ...}`. (b) **Live-frontend bulk form-urlencoded** `cartProductIds=...&cartProductsNames=...&cartProductPrices=...&cartQuantities=...&cartIsLiquors=...&units=...&device_id=...` (each key may repeat for multiple items). Auto-routes to `carts` (if `user_id` is set) or `temp_carts` (guest by `device_id`). |
| POST   | `/getCart`                            | Unified getter — `{user_id?, device_id?}` |
| POST   | `/getCartDetails`                     | PHP-style — `{device_id}` |
| POST   | `/getCartDetailsForUser`              | PHP-style — `{user_id}` |
| GET    | `/deleteFromCart/:id`                 | path: cart row id |
| POST   | `/updateCartData`                     | `{id, quantity}` |
| POST   | `/deleteAllCartItems`                 | Unified clear — `{user_id?, device_id?}` |
| GET    | `/clearCart/:device_id`               | |
| GET    | `/clearCartForUser/:user_id`          | |
| POST   | `/addMultipleCartItems`               | `{items: [...]}` |
| POST   | `/compareProduct`                     | `{product_ids: [1001,1002]}` |

### Temp cart (guest, device-scoped)

| Method | Path                                  |
|--------|---------------------------------------|
| POST   | `/addToTempCart`                      |
| POST   | `/getTempCartDetailsForUser`          |
| GET    | `/deleteFromTempCart/:id`             |
| POST   | `/updateTempCartData`                 |
| POST   | `/transferFromTempCart`               |
| GET    | `/clearTempCart/:device_id`           |
| POST   | `/addMultipleTempCartItems`           |

---

## 4. Orders

| Method | Path                                                | Notes |
|--------|-----------------------------------------------------|-------|
| POST   | `/createOrder`                                      | `{user_id, shop_id, name, email, mobile, payment_type, order_date, order_time, tips?, wallet_amount?}` — converts user cart → order, applies `tax_rate` & `commission_rate` from shop, calls Square (stub by default), credits 5% bonus on orders > $100, logs outlet ledger row |
| GET    | `/orderList/:user_id`                               | Auto-marks orders >= 600 s old as abandoned (status=2) |
| GET    | `/orderDetails/:order_id`                           | Includes nested products + shop |
| POST   | `/cancelOrder`                                      | `{id, cancellation_reason}` |
| GET    | `/checkCancellationCharge/:id`                      | 10% if accepted, else 0 |
| GET    | `/deleteOrderHistory/:id`                           | sets `deleted_by_user=1` |
| GET    | `/checkOrderStatus/:id`                             | |
| GET    | `/reOrder/:order_id`                                | refills cart from past order |
| GET    | `/myRecenntOrdersShopWise/:user_id/:shop_id`        | last 10 orders |
| GET    | `/updateOutletReceivablePayment/:shop_id`           | |

`order.status` numbers: `0` New · `1` Accepted · `2` Abandoned · `3` Cancelled · `4` Served.

---

## 5. Vault (premium spirit storage)

| Method | Path                                                | Notes |
|--------|-----------------------------------------------------|-------|
| GET    | `/fetchVaultCategories`                             | |
| GET    | `/fetchVaultProducts[/:sub_category_id]`            | |
| GET    | `/fetchVaultProductPrices/:product_id`              | |
| POST   | `/addToVaultCart`                                   | |
| GET    | `/deleteFromVaultCart/:id`                          | |
| GET POST| `/fetchVaultCartItems`                             | by `device_id` |
| GET    | `/fetchVaultShops[/:vault_category_id]`             | |
| POST   | `/createVaultOrder`                                 | converts vault cart → vault order, default 1-yr validity |
| GET    | `/getVaultOrderList/:user_id`                       | with nested products |
| GET    | `/fetchVaultOrderDetails/:order_id`                 | |
| POST   | `/renewVault`                                       | `{vault_order_id, amount}` extends end_date by 1 year |
| GET    | `/fetchUserVaultItems/:user_id`                     | adds `remaining_quantity` after redeems |
| GET    | `/fetchVaultUserRedeems/:user_id`                   | |
| POST   | `/redeemItemFromVault`                              | `{user_id, order_id, quantity, shop_id}` |
| GET    | `/deleteVaultHistory/:id`                           | |

---

## 6. Wallet

| Method | Path                                | Notes |
|--------|-------------------------------------|-------|
| POST   | `/add_wallet_balance`               | `{user_id, amount, credit_type?}` |
| GET    | `/fetch_wallet_balance/:user_id`    | returns balance + tx list |
| POST   | `/stripePaymentSubmit`              | currently records the credit; flip on real Stripe by wiring SDK |

---

## 7. Favourites · Watchlist · Search

| Method | Path                                               |
|--------|----------------------------------------------------|
| POST   | `/addToFavourite`                                  |
| GET    | `/removeFromFavourite/:product_id/:user_id`        |
| GET    | `/favouriteList/:user_id`                          |
| POST   | `/addToWatchList`                                  |
| GET    | `/removeFromWatchList/:store_id/:user_id`          |
| GET    | `/viewWatchList/:user_id`                          |
| GET POST| `/watchListPrice`                                 |
| POST   | `/searchData`                                      |
| GET    | `/getUserSearchHistory/:user_id`                   |
| GET    | `/deleteSearchData/:id`                            |

---

## 8. Dashboards

| Method | Path                                            | Notes |
|--------|-------------------------------------------------|-------|
| GET    | `/fetchDashboardDataForUsers/:user_id`          | logged-in: cities + banners + shops + categories + vault_categories + events + user + wallet_balance + cart_quantity + unread_notifications |
| GET    | `/fetchDashboardDataForTempUsers`               | (used by live checkout site) |
| GET    | `/fetchDashboardDataForGuestUser`               | |

---

## 9. Notifications

| Method | Path                                |
|--------|-------------------------------------|
| GET    | `/notificationList/:user_id`        |
| GET    | `/userNotificationList/:user_id`    |
| GET    | `/readNotification/:user_id`        |
| GET    | `/userNotificationCount/:user_id`   |

---

## 10. Table booking

| Method | Path                                            |
|--------|-------------------------------------------------|
| POST   | `/tableBookingRequests`                         |
| GET    | `/getTableBookingRequests/:user_id`             |
| GET    | `/getTableBookingRequestDetails/:id`            |
| POST   | `/rescheduleTableBooking`                       |
| POST   | `/cancelTableBooking`                           |
| GET    | `/deleteTableBookingHistory/:id`                |

---

## 11. Ambassador / Leads / Contact / Cards

| Method | Path                                |
|--------|-------------------------------------|
| POST   | `/requestToBecomeAmbassador`        |
| GET POST| `/fetchAmbassadorData`             |
| POST   | `/createLeads`                      |
| POST   | `/saveContact`                      |
| POST   | `/saveCards`                        |
| GET    | `/fetchCards/:user_id`              |
| GET    | `/deleteCard/:id`                   |

---

## 12. Table-side ordering (`tbl_orders`)

| Method | Path                              |
|--------|-----------------------------------|
| POST   | `/createTblOrder`                 |
| GET    | `/tblOrderList/:device_id`        |
| GET    | `/tblOrderDetails/:order_id`      |

---

## Demo data (after `yarn seed`)

| Item     | Value                                   |
|----------|-----------------------------------------|
| Customer | `demo@liquidity.com` / `demo123` (sqlId 9001) |
| Outlet   | `Liquidity Bar — Demo` (sqlId 34)       |
| Universal OTP | `123456` (matches PHP behaviour)   |

---

## End-to-end smoke test (curl)

```bash
BASE=http://localhost:8003/api

# 1. Health
curl -s "$BASE/health"

# 2. Login
curl -s -X POST "$BASE/userLogin" -H 'Content-Type: application/json' \
  -d '{"email":"demo@liquidity.com","password":"demo123"}'

# 3. Live-frontend bulk addToCart (form-urlencoded — exactly what the
#    checkout.liquiditybars.com Next.js app sends)
curl -s -X POST "$BASE/addToCart" \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data 'device_id=DEV1&cartProductIds=1001&cartProductsNames=Jack+Daniels&cartProductPrices=12.00&cartQuantities=1&cartIsLiquors=1&units=shot'

# 4. Get cart
curl -s -X POST "$BASE/getCart" -H 'Content-Type: application/json' \
  -d '{"device_id":"DEV1"}'

# 5. Place order
curl -s -X POST "$BASE/createOrder" -H 'Content-Type: application/json' \
  -d '{"user_id":9001,"shop_id":34,"name":"Demo","email":"demo@liquidity.com","mobile":"9999","payment_type":1,"order_date":"2026-06-23","order_time":"21:00","tips":2}'

# 6. Order list
curl -s "$BASE/orderList/9001"
```
