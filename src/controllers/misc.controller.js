// Wallet, watchlist, favourites, search history, dashboard, notifications,
// table-booking, ambassador, cards, contact, and tbl_orders (table-side
// ordering). These mirror the remaining functions in the original PHP API.
const https = require('https');
const M = require('../models');
const square = require('../utils/square');
const { ok, fail, nextSqlId, toPhpRow, toPhpRows, asset } = require('../utils/helpers');

const numberValue = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

function haversineKm(lat1, lng1, lat2, lng2) {
  const values = [lat1, lng1, lat2, lng2].map(Number);
  if (values.some(value => !Number.isFinite(value))) return 0;
  const [aLat, aLng, bLat, bLng] = values;
  const radians = degree => (degree * Math.PI) / 180;
  const dLat = radians(bLat - aLat);
  const dLng = radians(bLng - aLng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(aLat)) * Math.cos(radians(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

async function createWalletEntry({
  user_id,
  type,
  amount,
  credit_type = 2,
  order_id = 0,
  transaction_id = String(Date.now())
}) {
  const sqlId = await nextSqlId('wallets', M.wallets);
  return M.wallets.create({
    sqlId,
    user_id: Number(user_id),
    type: Number(type),
    credit_type: Number(credit_type),
    amount: Number(amount || 0),
    order_id: Number(order_id || 0),
    transaction_id: String(transaction_id),
    date_time: new Date(),
    status: 1,
    is_active: 1,
    is_deleted: 0
  });
}

function stripeCharge({ amount, token }) {
  return new Promise((resolve, reject) => {
    const payload = new URLSearchParams({
      amount: String(Math.round(Number(amount || 0) * 100)),
      currency: 'cad',
      source: String(token || ''),
      description: 'Payment from App'
    }).toString();

    const request = https.request({
      hostname: 'api.stripe.com',
      path: '/v1/charges',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, response => {
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          if (response.statusCode >= 200 && response.statusCode < 300) resolve(parsed);
          else reject(new Error(parsed.error?.message || 'Stripe payment failed'));
        } catch (error) {
          reject(error);
        }
      });
    });

    request.on('error', reject);
    request.write(payload);
    request.end();
  });
}

function shopImageRow(shop) {
  return { ...toPhpRow(shop), image: asset('shops', shop.image) };
}

function productImageRow(product) {
  return { ...toPhpRow(product), image: asset('products', product.image) };
}

// ============== WALLET ==============

exports.add_wallet_balance = async (req, res) => {
  const data = { ...req.body };
  if (!data.user_id) return fail(res, 'user_id required');
  data.user_id = Number(data.user_id);
  data.amount = Number(data.amount || 0);
  data.type = 1;
  data.credit_type = data.credit_type || 1;
  data.date_time = new Date();
  data.transaction_id = data.transaction_id || String(Date.now());
  data.status = 1;
  data.is_active = 1;
  data.is_deleted = 0;
  data.sqlId = await nextSqlId('wallets', M.wallets);
  const row = await M.wallets.create(data);
  return ok(res, 'Wallet balance added successfully', { wallet: toPhpRow(row) });
};

exports.fetch_wallet_balance = async (req, res) => {
  try {
    const user_id = Number(req.params.user_id);
    const rows = await M.wallets.find({ user_id }).sort({ sqlId: -1 }).lean();

    const activeRows = rows.filter(row =>
      Number(row.status) === 1 &&
      Number(row.is_active) === 1 &&
      Number(row.is_deleted) === 0
    );

    const wallet_balance = activeRows.reduce((balance, row) => {
      return balance + (Number(row.type) === 1 ? Number(row.amount || 0) : -Number(row.amount || 0));
    }, 0);

    const wallets = toPhpRows(rows);
    return ok(res, 'Success', {
      wallets,
      wallet_balance,
      transactions: wallets,
      balance: wallet_balance
    });
  } catch (err) {
    return fail(res, 'Failed to fetch wallet balance', { error: err.message });
  }
};

exports.stripePaymentSubmit = async (req, res) => {
  try {
    const amount = Number(req.body.amount || 0);
    const token = String(req.body.token || '').trim();
    if (!amount || !token) return fail(res, 'amount and token are required');

    if (process.env.STRIPE_ENABLED === '1') {
      if (!process.env.STRIPE_SECRET_KEY) {
        return fail(res, 'STRIPE_SECRET_KEY is not configured');
      }
      const charge = await stripeCharge({ amount, token });
      return ok(res, 'Success', {
        transaction_id: charge.balance_transaction || charge.id
      });
    }

    return ok(res, 'Success', {
      transaction_id: `mock_stripe_${Date.now()}`,
      payment_mode: 'mock'
    });
  } catch (err) {
    return fail(res, err.message || 'Invalid data');
  }
};

// ============== FAVOURITES ==============

exports.addToFavourite = async (req, res) => {
  const { user_id, product_id } = req.body;
  if (!user_id || !product_id) return fail(res, 'user_id and product_id required');
  const exists = await M.favourites.findOne({ user_id: Number(user_id), product_id: Number(product_id) });
  if (exists) return ok(res, 'Already in favourites');
  const sqlId = await nextSqlId('favourites', M.favourites);
  await M.favourites.create({ sqlId, user_id: Number(user_id), product_id: Number(product_id) });
  return ok(res, 'Added to favourites successfully');
};

exports.removeFromFavourite = async (req, res) => {
  const { product_id, user_id } = req.params;
  await M.favourites.deleteOne({ product_id: Number(product_id), user_id: Number(user_id) });
  return ok(res, 'Removed from favourites');
};

exports.favouriteList = async (req, res) => {
  try {
    const user_id = Number(req.params.user_id);
    const favourites = await M.favourites.find({ user_id }).lean();
    const ids = favourites.map(row => Number(row.product_id));
    const productRows = await M.products.find({ sqlId: { $in: ids } }).lean();

    const items = await Promise.all(productRows.map(async product => {
      const shop = await M.shops.findOne({ sqlId: Number(product.shop_id) }).lean();
      return {
        ...productImageRow(product),
        shop_name: shop ? shop.name : '',
        is_fav: 1
      };
    }));

    return ok(res, 'Success', { items, favourites: items });
  } catch (err) {
    return fail(res, 'Failed to fetch favourites', { error: err.message });
  }
};

// ============== WATCH LIST ==============

exports.addToWatchList = async (req, res) => {
  const { user_id, store_id } = req.body;
  if (!user_id || !store_id) return fail(res, 'user_id and store_id required');
  const exists = await M.watch_lists.findOne({ user_id: Number(user_id), store_id: Number(store_id) });
  if (exists) return ok(res, 'Already in watchlist');
  const sqlId = await nextSqlId('watch_lists', M.watch_lists);
  await M.watch_lists.create({ sqlId, user_id: Number(user_id), store_id: Number(store_id) });
  return ok(res, 'Added to watchlist successfully');
};

exports.removeFromWatchList = async (req, res) => {
  const { store_id, user_id } = req.params;
  await M.watch_lists.deleteOne({ store_id: Number(store_id), user_id: Number(user_id) });
  return ok(res, 'Removed from watchlist');
};

exports.viewWatchList = async (req, res) => {
  try {
    const user_id = Number(req.params.user_id);
    const watchRows = await M.watch_lists.find({ user_id }).lean();
    const ids = watchRows.map(row => Number(row.store_id));
    const shopRows = await M.shops.find({ sqlId: { $in: ids } }).lean();

    const stores = shopRows.map(shop => ({
      ...shopImageRow(shop),
      is_in_watchlist: 1
    }));

    return ok(res, 'Success', { stores, watch_list: stores });
  } catch (err) {
    return fail(res, 'Failed to fetch watchlist', { error: err.message });
  }
};

exports.watchListPrice = async (req, res) => {
  const user_id = Number(req.body.user_id || req.query.user_id);
  const wl = await M.watch_lists.find({ user_id }).lean();
  const shopIds = wl.map(w => w.store_id);
  const products = await M.products.find({ shop_id: { $in: shopIds }, is_active: 1, is_deleted: 0 }).lean();
  return ok(res, 'Success', {
    products: products.map(p => ({ ...toPhpRow(p), image: asset('products', p.image) }))
  });
};

// ============== SEARCH ==============

exports.searchData = async (req, res) => {
  try {
    const input = { ...req.query, ...req.body };
    const user_id = Number(input.user_id || 0);
    const keyword = String(input.keyword || '').trim();
    const lat = numberValue(input.lat, 43.6532);
    const lng = numberValue(input.lng, -79.3832);
    const order_date = new Date().toISOString().slice(0, 10);

    const shopFilter = {
      is_active: 1,
      is_deleted: 0,
      ...(keyword ? {
        $or: [
          { name: { $regex: keyword, $options: 'i' } },
          { address: { $regex: keyword, $options: 'i' } }
        ]
      } : {})
    };

    const productFilter = {
      is_active: 1,
      is_deleted: 0,
      ...(keyword ? { name: { $regex: keyword, $options: 'i' } } : {})
    };

    const [shopRows, productRows, watchRows] = await Promise.all([
      M.shops.find(shopFilter).lean(),
      M.products.find(productFilter).sort({ sqlId: 1 }).limit(20).lean(),
      user_id ? M.watch_lists.find({ user_id }).lean() : []
    ]);

    const watchSet = new Set(watchRows.map(row => Number(row.store_id)));
    const stores = shopRows.map(shop => {
      const distance = haversineKm(lat, lng, shop.lat, shop.lng);
      return {
        ...shopImageRow(shop),
        distance: Number(distance.toFixed(2)),
        time: Math.round((distance / 30) * 60),
        is_in_watchlist: watchSet.has(Number(shop.sqlId)) ? 1 : 0
      };
    });

    const items = [];
    for (const product of productRows) {
      const shop = await M.shops.findOne({
        sqlId: Number(product.shop_id),
        is_active: 1,
        is_deleted: 0
      }).lean();
      if (!shop) continue;

      const item = productImageRow(product);
      const daily = await M.product_date_prices.findOne({
        product_id: Number(product.sqlId),
        order_date
      }).lean();

      if (daily) {
        item.price = daily.price;
        item.highest_price = daily.highest_price;
        item.lowest_price = daily.lowest_price;
        item.current_price = daily.current_price;
        item.order_date = daily.order_date;
      } else {
        item.order_date = order_date;
      }

      item.shop_name = shop.name;
      item.shop_image = asset('shops', shop.image);
      item.shop_address = shop.address;
      item.is_fixed_price = shop.is_fixed_price;
      items.push(item);
    }

    if (user_id && keyword) {
      const sqlId = await nextSqlId('user_search_keywords', M.user_search_keywords);
      await M.user_search_keywords.create({ sqlId, user_id, keyword });
    }

    return ok(res, 'Success', {
      stores,
      items,
      shops: stores,
      products: items
    });
  } catch (err) {
    return fail(res, 'Search failed', { error: err.message });
  }
};

exports.getUserSearchHistory = async (req, res) => {
  try {
    const user_id = Number(req.params.user_id);
    const rows = await M.user_search_keywords.find({ user_id }).sort({ sqlId: -1 }).lean();

    const seen = new Set();
    const user_search_keywords = [];
    for (const row of rows) {
      const keyword = String(row.keyword || '');
      if (!keyword || seen.has(keyword.toLowerCase())) continue;
      seen.add(keyword.toLowerCase());
      user_search_keywords.push({ keyword });
      if (user_search_keywords.length === 10) break;
    }

    return ok(res, 'Success', {
      user_search_keywords,
      history: user_search_keywords
    });
  } catch (err) {
    return fail(res, 'Failed to fetch search history', { error: err.message });
  }
};

exports.deleteSearchData = async (req, res) => {
  await M.user_search_keywords.deleteOne({ sqlId: Number(req.params.id) });
  return ok(res, 'Search entry deleted');
};

// ============== DASHBOARD ==============

async function buildDashboardCompatibility(user_id = 0) {
  const [subRows, bannerRows, shopRows] = await Promise.all([
    M.sub_categories.find({
      category_id: 1,
      is_active: 1,
      is_deleted: 0
    }).lean(),
    M.banners.find({ is_active: 1, is_deleted: 0 }).sort({ sqlId: 1 }).lean(),
    M.shops.find({ is_active: 1, is_deleted: 0 }).sort({ sqlId: 1 }).lean()
  ]);

  const sub_categories = subRows.map(sub => ({
    ...toPhpRow(sub),
    image: asset('sub_categories', sub.image)
  }));
  const banners = bannerRows.map(banner => ({
    ...toPhpRow(banner),
    image: asset('banners', banner.image)
  }));

  let watch_list_stores = [];
  let favourite_items = [];
  let watchSet = new Set();

  if (user_id) {
    const [watchRows, favouriteRows] = await Promise.all([
      M.watch_lists.find({ user_id }).lean(),
      M.favourites.find({ user_id }).lean()
    ]);

    watchSet = new Set(watchRows.map(row => Number(row.store_id)));
    const favouriteIds = favouriteRows.map(row => Number(row.product_id));

    const [watchShops, favouriteProducts] = await Promise.all([
      M.shops.find({ sqlId: { $in: [...watchSet] } }).lean(),
      M.products.find({ sqlId: { $in: favouriteIds } }).lean()
    ]);

    watch_list_stores = watchShops.map(shop => ({
      ...shopImageRow(shop),
      is_in_watchlist: 1
    }));
    favourite_items = favouriteProducts.map(product => productImageRow(product));
  }

  const shops = shopRows.map(shop => ({
    ...shopImageRow(shop),
    is_in_watchlist: watchSet.has(Number(shop.sqlId)) ? 1 : 0
  }));

  const dashboard = {
    sub_categories,
    banners,
    shops
  };

  if (user_id) {
    const orders = await M.orders.find({
      user_id,
      is_active: 1,
      is_deleted: 0,
      deleted_by_user: 0
    }).sort({ sqlId: -1 }).limit(10).lean();

    dashboard.watch_list_stores = watch_list_stores;
    dashboard.favourite_items = favourite_items;
    dashboard.orders = toPhpRows(orders);
    dashboard.last_orders = toPhpRows(orders.slice(0, 5));
  }

  return dashboard;
}

exports.fetchDashboardDataForUsers = async (req, res) => {
  try {
    const data = await buildDashboardCompatibility(Number(req.params.user_id));
    return ok(res, 'Success', data);
  } catch (err) {
    return fail(res, 'Failed to fetch dashboard', { error: err.message });
  }
};

exports.fetchDashboardDataForTempUsers = async (_req, res) => {
  try {
    const data = await buildDashboardCompatibility(0);
    return ok(res, 'Success', data);
  } catch (err) {
    return fail(res, 'Failed to fetch dashboard', { error: err.message });
  }
};

exports.fetchDashboardDataForGuestUser = async (_req, res) => {
  try {
    const data = await buildDashboardCompatibility(0);
    return ok(res, 'Success', data);
  } catch (err) {
    return fail(res, 'Failed to fetch dashboard', { error: err.message });
  }
};

// ============== NOTIFICATIONS ==============

exports.notificationList = async (req, res) => {
  const user_id = Number(req.params.user_id);
  const rows = await M.notifications.find({
    user_id, is_active: 1, is_deleted: 0
  }).sort({ sqlId: -1 }).lean();
  return ok(res, 'Success', { notifications: toPhpRows(rows) });
};

exports.userNotificationList = async (req, res) => {
  const user_id = Number(req.params.user_id);
  const rows = await M.user_notifications.find({
    user_id, is_active: 1, is_deleted: 0
  }).sort({ sqlId: -1 }).lean();
  return ok(res, 'Success', { notifications: toPhpRows(rows) });
};

exports.readNotification = async (req, res) => {
  const user_id = Number(req.params.user_id);
  await M.user_notifications.updateMany({ user_id }, { $set: { is_read: 1 } });
  return ok(res, 'All notifications marked as read');
};

exports.userNotificationCount = async (req, res) => {
  const user_id = Number(req.params.user_id);
  const count = await M.user_notifications.countDocuments({ user_id, is_read: 0, is_active: 1, is_deleted: 0 });
  return ok(res, 'Success', { count });
};

// ============== TABLE BOOKING ==============

exports.tableBookingRequests = async (req, res) => {
  const data = { ...req.body };
  if (!data.user_id || !data.shop_id) return fail(res, 'user_id and shop_id required');
  data.user_id = Number(data.user_id);
  data.shop_id = Number(data.shop_id);
  data.unique_id = 'LIQTB-' + Math.floor(100000 + Math.random() * 900000);
  data.is_active = 1;
  data.is_deleted = 0;
  data.sqlId = await nextSqlId('table_booking_requests', M.table_booking_requests);
  const row = await M.table_booking_requests.create(data);
  return ok(res, 'Table booking request submitted successfully', { booking: toPhpRow(row) });
};

exports.getTableBookingRequests = async (req, res) => {
  const user_id = Number(req.params.user_id);
  const rows = await M.table_booking_requests.find({
    user_id, deleted_by_user: 0, is_active: 1, is_deleted: 0
  }).sort({ sqlId: -1 }).lean();
  const out = await Promise.all(rows.map(async r => {
    const shop = await M.shops.findOne({ sqlId: r.shop_id }).lean();
    return { ...toPhpRow(r), shop: shop ? { ...toPhpRow(shop), image: asset('shops', shop.image) } : {} };
  }));
  return ok(res, 'Success', { bookings: out });
};

exports.getTableBookingRequestDetails = async (req, res) => {
  const id = Number(req.params.id);
  const r = await M.table_booking_requests.findOne({ sqlId: id }).lean();
  if (!r) return fail(res, 'Booking not found');
  const shop = await M.shops.findOne({ sqlId: r.shop_id }).lean();
  return ok(res, 'Success', {
    booking: { ...toPhpRow(r), shop: shop ? { ...toPhpRow(shop), image: asset('shops', shop.image) } : {} }
  });
};

exports.rescheduleTableBooking = async (req, res) => {
  const { id, date, slot } = req.body;
  await M.table_booking_requests.updateOne(
    { sqlId: Number(id) },
    { $set: { date: date ? new Date(date) : new Date(), slot, is_rescheduled: 1 } }
  );
  return ok(res, 'Booking rescheduled successfully');
};

exports.cancelTableBooking = async (req, res) => {
  const { id, cancellation_reason } = req.body;
  await M.table_booking_requests.updateOne(
    { sqlId: Number(id) },
    { $set: { is_cancelled: 1, cancellation_reason: cancellation_reason || '' } }
  );
  return ok(res, 'Table booking cancelled');
};

exports.deleteTableBookingHistory = async (req, res) => {
  await M.table_booking_requests.updateOne(
    { sqlId: Number(req.params.id) },
    { $set: { deleted_by_user: 1 } }
  );
  return ok(res, 'Booking history removed');
};

// ============== AMBASSADOR / LEADS / CONTACT ==============

exports.requestToBecomeAmbassador = async (req, res) => {
  const data = { ...req.body };
  if (!data.user_id) return fail(res, 'user_id required');
  data.user_id = Number(data.user_id);
  data.created_at = new Date();
  data.is_active = 1;
  data.is_deleted = 0;
  data.sqlId = await nextSqlId('become_ambassador_requests', M.become_ambassador_requests);
  await M.become_ambassador_requests.create(data);
  return ok(res, 'Ambassador request submitted successfully');
};

exports.fetchAmbassadorData = async (req, res) => {
  const user_id = Number(req.body.user_id || req.query.user_id);
  const u = await M.users.findOne({ sqlId: user_id }).lean();
  const referredUsers = u && u.referral_code
    ? await M.users.find({ referrer_code: u.referral_code }).lean()
    : [];
  return ok(res, 'Success', {
    user: u ? toPhpRow(u) : null,
    referrals_count: referredUsers.length,
    referrals: toPhpRows(referredUsers)
  });
};

exports.createLeads = async (req, res) => {
  const data = { ...req.body };
  data.is_active = 1;
  data.is_deleted = 0;
  data.sqlId = await nextSqlId('leads', M.leads);
  await M.leads.create(data);
  return ok(res, 'Lead recorded successfully');
};

exports.saveContact = async (req, res) => {
  const data = { ...req.body };
  data.created_at = new Date();
  data.is_active = 1;
  data.is_deleted = 0;
  data.sqlId = await nextSqlId('contacts', M.contacts);
  await M.contacts.create(data);
  return ok(res, 'Your message has been received. We will reach out shortly.');
};

// ============== USER CARDS ==============

exports.saveCards = async (req, res) => {
  const data = { ...req.body };
  if (!data.user_id) return fail(res, 'user_id required');
  data.user_id = Number(data.user_id);
  data.is_active = 1;
  data.is_deleted = 0;
  data.sqlId = await nextSqlId('user_cards', M.user_cards);
  const row = await M.user_cards.create(data);
  return ok(res, 'Card saved successfully', { card: toPhpRow(row) });
};

exports.fetchCards = async (req, res) => {
  const user_id = Number(req.params.user_id);
  const rows = await M.user_cards.find({ user_id, is_active: 1, is_deleted: 0 }).lean();
  return ok(res, 'Success', { cards: toPhpRows(rows) });
};

exports.deleteCard = async (req, res) => {
  await M.user_cards.deleteOne({ sqlId: Number(req.params.id) });
  return ok(res, 'Card deleted');
};

// ============== TBL ORDERS (table-side ordering) ==============

exports.createTblOrder = async (req, res) => {
  const data = { ...req.body };
  data.unique_id = 'LIQTBL-' + Math.floor(100000 + Math.random() * 900000);
  data.created_at = new Date();
  data.is_active = 1;
  data.is_deleted = 0;
  data.sqlId = await nextSqlId('tbl_orders', M.tbl_orders);
  const order = await M.tbl_orders.create(data);

  const items = req.body.items || [];
  for (const it of items) {
    const id = await nextSqlId('tbl_order_products', M.tbl_order_products);
    await M.tbl_order_products.create({
      sqlId: id,
      order_id: order.sqlId,
      product_id: it.product_id,
      product_name: it.product_name,
      price: it.price,
      quantity: it.quantity,
      shop_id: data.shop_id,
      order_date: new Date(),
      is_active: 1,
      is_deleted: 0
    });
  }
  return ok(res, 'Table order placed successfully', { order: toPhpRow(order) });
};

exports.tblOrderList = async (req, res) => {
  const device_id = req.params.device_id;
  const order_date = req.query.order_date || '';
  const table_no = req.query.table_no || '';
  const filter = { device_id, is_active: 1, is_deleted: 0 };
  if (order_date) filter.order_date = order_date;
  if (table_no) filter.table_no = table_no;
  const rows = await M.tbl_orders.find(filter).sort({ sqlId: -1 }).lean();
  return ok(res, 'Success', { orders: toPhpRows(rows) });
};

exports.tblOrderDetails = async (req, res) => {
  const order_id = Number(req.params.order_id);
  const o = await M.tbl_orders.findOne({ sqlId: order_id }).lean();
  if (!o) return fail(res, 'Order not found');
  const products = await M.tbl_order_products.find({ order_id, is_active: 1, is_deleted: 0 }).lean();
  return ok(res, 'Success', { order: { ...toPhpRow(o), products: toPhpRows(products) } });
};
