const router = require('express').Router();

const auth = require('../controllers/auth.controller');
const cat = require('../controllers/catalog.controller');
const cart = require('../controllers/cart.controller');
const order = require('../controllers/order.controller');
const vault = require('../controllers/vault.controller');
const misc = require('../controllers/misc.controller');

// =================================================================
// EXACT PHP Api.php endpoints — same paths, same response shape
// =================================================================

// ---------- Auth & profile ----------
router.post('/userRegistration', auth.userRegistration);
router.post('/verifyUser', auth.verifyUser);
router.post('/userLogin', auth.userLogin);
router.post('/loginWithOtp', auth.loginWithOtp);
router.post('/otpVerification', auth.otpVerification);
router.post('/forgetPassword', auth.forgetPassword);
router.post('/updateProfile', auth.updateProfile);
router.post('/updateMyProfile', auth.updateMyProfile);
router.post('/updatePassword', auth.updatePassword);
router.get('/delete_account/:id', auth.deleteAccount);

// ---------- Catalog ----------
router.get('/fetchCategories', cat.fetchCategories);
router.get('/fetchCategoriesByShop/:shop_id', cat.fetchCategoriesByShop);
router.get('/fetchSubCategories', cat.fetchSubCategories);
router.get('/fetchSubCategories/:category_id', cat.fetchSubCategories);
router.get('/fetchHomePageData', cat.fetchHomePageData);
router.get('/fetchCities', cat.fetchCities);
router.get('/fetchBanners', cat.fetchBanners);
router.get('/fetchEvents', cat.fetchEvents);
router.get('/fetchShops', cat.fetchShops);
router.get('/fetchShops/:city_id', cat.fetchShops);
router.get('/fetchProducts/:sub_category_id/:shop_id', cat.fetchProducts);
router.get('/fetchProductsNew/:user_id/:sub_category_id/:shop_id', cat.fetchProductsNew);
router.get('/fetchProductsForGuestUser/:sub_category_id/:shop_id', cat.fetchProductsForGuestUser);
router.get('/fetchFoodProducts/:category_id/:shop_id', cat.fetchFoodProducts);
router.get('/fetchOtherProducts/:sub_category_id/:shop_id', cat.fetchOtherProducts);
router.get('/fetchOtherProductsByCategory/:category_id/:shop_id/:user_id', cat.fetchOtherProductsByCategory);
router.get('/fetchAllProducts/:shop_id', cat.fetchAllProducts);
router.get('/fetchMistures/:shop_id', cat.fetchMistures);
router.get('/getShopDetails/:shop_id', cat.getShopDetails);
router.get('/fetchShopsByType/:is_fixed', cat.fetchShopsByType);
router.post('/filterShops', cat.filterShops);
router.get('/filterShops', cat.filterShops);
router.get('/getAllDataForSearch', cat.getAllDataForSearch);
router.post('/getSearchProducts', cat.getSearchProducts);
router.get('/getSearchProducts', cat.getSearchProducts);
router.post('/restaurantTimeSlots', cat.restaurantTimeSlots);
router.get('/restaurantTimeSlots', cat.restaurantTimeSlots);
router.post('/searchRestaurantForTableBooking', cat.searchRestaurantForTableBooking);
router.get('/categoryWiseShops/:id', cat.categoryWiseShops);
router.get('/categoryWiseVaultShops/:id', cat.categoryWiseVaultShops);
router.get('/productWiseDailyPrices/:id', cat.productWiseDailyPrices);

// ---------- Cart (user) ----------
router.post('/addToCart', cart.addToCart);
router.post('/getCart', cart.getCart);
router.post('/deleteAllCartItems', cart.deleteAllCartItems);
router.post('/getCartDetails', cart.getCartDetails);
router.post('/getCartDetailsForUser', cart.getCartDetailsForUser);
router.get('/deleteFromCart/:id', cart.deleteFromCart);
router.post('/updateCartData', cart.updateCartData);
router.get('/clearCart/:device_id', cart.clearCart);
router.get('/clearCartForUser/:user_id', cart.clearCartForUser);
router.post('/addMultipleCartItems', cart.addMultipleCartItems);
router.post('/compareProduct', cart.compareProduct);

// ---------- Cart (temp / device) ----------
router.post('/addToTempCart', cart.addToTempCart);
router.post('/getTempCartDetailsForUser', cart.getTempCartDetailsForUser);
router.get('/deleteFromTempCart/:id', cart.deleteFromTempCart);
router.post('/updateTempCartData', cart.updateTempCartData);
router.post('/transferFromTempCart', cart.transferFromTempCart);
router.get('/clearTempCart/:device_id', cart.clearTempCart);
router.post('/addMultipleTempCartItems', cart.addMultipleTempCartItems);

// ---------- Orders ----------
router.post('/createOrder', order.createOrder);
router.get('/orderList/:user_id', order.orderList);
router.get('/orderDetails/:order_id', order.orderDetails);
router.post('/cancelOrder', order.cancelOrder);
router.get('/checkCancellationCharge/:id', order.checkCancellationCharge);
router.get('/deleteOrderHistory/:id', order.deleteOrderHistory);
router.get('/checkOrderStatus/:id', order.checkOrderStatus);
router.get('/reOrder/:order_id', order.reOrder);
router.get('/myRecenntOrdersShopWise/:user_id/:shop_id', order.myRecenntOrdersShopWise);
router.get('/updateOutletReceivablePayment/:shop_id', order.updateOutletReceivablePayment);

// ---------- Vault ----------
router.get('/fetchVaultCategories', vault.fetchVaultCategories);
router.get('/fetchVaultProducts', vault.fetchVaultProducts);
router.get('/fetchVaultProducts/:sub_category_id', vault.fetchVaultProducts);
router.get('/fetchVaultProductPrices/:product_id', vault.fetchVaultProductPrices);
router.post('/addToVaultCart', vault.addToVaultCart);
router.get('/deleteFromVaultCart/:id', vault.deleteFromVaultCart);
router.post('/fetchVaultCartItems', vault.fetchVaultCartItems);
router.get('/fetchVaultCartItems', vault.fetchVaultCartItems);
router.get('/fetchVaultShops', vault.fetchVaultShops);
router.get('/fetchVaultShops/:vault_category_id', vault.fetchVaultShops);
router.post('/createVaultOrder', vault.createVaultOrder);
router.get('/getVaultOrderList/:user_id', vault.getVaultOrderList);
router.get('/fetchVaultOrderDetails/:order_id', vault.fetchVaultOrderDetails);
router.post('/renewVault', vault.renewVault);
router.get('/fetchUserVaultItems/:user_id', vault.fetchUserVaultItems);
router.get('/fetchVaultUserRedeems/:user_id', vault.fetchVaultUserRedeems);
router.post('/redeemItemFromVault', vault.redeemItemFromVault);
router.get('/deleteVaultHistory/:id', vault.deleteVaultHistory);

// ---------- Wallet ----------
router.post('/add_wallet_balance', misc.add_wallet_balance);
router.get('/fetch_wallet_balance/:user_id', misc.fetch_wallet_balance);
router.post('/stripePaymentSubmit', misc.stripePaymentSubmit);

// ---------- Favourites ----------
router.post('/addToFavourite', misc.addToFavourite);
router.get('/removeFromFavourite/:product_id/:user_id', misc.removeFromFavourite);
router.get('/favouriteList/:user_id', misc.favouriteList);

// ---------- Watchlist ----------
router.post('/addToWatchList', misc.addToWatchList);
router.get('/removeFromWatchList/:store_id/:user_id', misc.removeFromWatchList);
router.get('/viewWatchList/:user_id', misc.viewWatchList);
router.post('/watchListPrice', misc.watchListPrice);
router.get('/watchListPrice', misc.watchListPrice);

// ---------- Search ----------
router.post('/searchData', misc.searchData);
router.get('/searchData', misc.searchData);
router.get('/getUserSearchHistory/:user_id', misc.getUserSearchHistory);
router.get('/deleteSearchData/:id', misc.deleteSearchData);

// ---------- Dashboards ----------
router.get('/fetchDashboardDataForUsers/:user_id', misc.fetchDashboardDataForUsers);
router.get('/fetchDashboardDataForTempUsers', misc.fetchDashboardDataForTempUsers);
router.get('/fetchDashboardDataForGuestUser', misc.fetchDashboardDataForGuestUser);

// ---------- Notifications ----------
router.get('/notificationList/:user_id', misc.notificationList);
router.get('/userNotificationList/:user_id', misc.userNotificationList);
router.get('/readNotification/:user_id', misc.readNotification);
router.get('/userNotificationCount/:user_id', misc.userNotificationCount);

// ---------- Table booking ----------
router.post('/tableBookingRequests', misc.tableBookingRequests);
router.get('/getTableBookingRequests/:user_id', misc.getTableBookingRequests);
router.get('/getTableBookingRequestDetails/:id', misc.getTableBookingRequestDetails);
router.post('/rescheduleTableBooking', misc.rescheduleTableBooking);
router.post('/cancelTableBooking', misc.cancelTableBooking);
router.get('/deleteTableBookingHistory/:id', misc.deleteTableBookingHistory);

// ---------- Ambassador / Leads / Contact ----------
router.post('/requestToBecomeAmbassador', misc.requestToBecomeAmbassador);
router.post('/fetchAmbassadorData', misc.fetchAmbassadorData);
router.get('/fetchAmbassadorData', misc.fetchAmbassadorData);
router.post('/createLeads', misc.createLeads);
router.post('/saveContact', misc.saveContact);

// ---------- User cards ----------
router.post('/saveCards', misc.saveCards);
router.get('/fetchCards/:user_id', misc.fetchCards);
router.get('/deleteCard/:id', misc.deleteCard);

// ---------- Table-side (tbl) orders ----------
router.post('/createTblOrder', misc.createTblOrder);
router.get('/tblOrderList/:device_id', misc.tblOrderList);
router.get('/tblOrderDetails/:order_id', misc.tblOrderDetails);

module.exports = router;
