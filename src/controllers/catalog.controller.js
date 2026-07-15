// Catalog — categories / sub-categories / shops / products / cities / banners / events.
// Mirrors PHP Api.php functions of the same names (response shape preserved).
const M = require('../models');
const { ok, asset, ymd, toPhpRow, toPhpRows } = require('../utils/helpers');

const today = () => ymd(new Date());

// ---------- Categories / sub-categories / cities / banners ----------

exports.fetchCategories = async (_req, res) => {
  const rows = await M.categories.find({ is_active: 1, is_deleted: 0 }).sort({ order_by: -1 }).lean();
  return ok(res, 'Success', { categories: toPhpRows(rows) });
};

exports.fetchSubCategories = async (req, res) => {
  const filter = { is_active: 1, is_deleted: 0 };
  const cid = req.params.category_id;
  if (cid) filter.category_id = Number(cid);
  const rows = await M.sub_categories.find(filter).lean();
  const sub_categories = rows.map(r => {
    const out = toPhpRow(r);
    out.image = asset('sub_categories', r.image);
    return out;
  });
  return ok(res, 'Success', { sub_categories });
};

exports.fetchCities = async (_req, res) => {
  const cities = await M.cities.find({ is_active: 1, is_deleted: 0 }).lean();
  return ok(res, 'Success', { cities: toPhpRows(cities) });
};

exports.fetchBanners = async (_req, res) => {
  const rows = await M.banners.find({ is_active: 1, is_deleted: 0 }).lean();
  const banners = rows.map(r => {
    const out = toPhpRow(r);
    out.image = asset('banners', r.image);
    return out;
  });
  return ok(res, 'Success', { banners });
};

exports.fetchEvents = async (_req, res) => {
  const rows = await M.events.find({ is_active: 1, is_deleted: 0 }).lean();
  const events = rows.map(r => {
    const out = toPhpRow(r);
    if (r.image) out.image = asset('events', r.image);
    return out;
  });
  return ok(res, 'Success', { events });
};

// ---------- Shops ----------

const shopRow = (s) => {
  const out = toPhpRow(s);
  out.image = asset('shops', s.image);
  return out;
};

const asNumber = (value, fallback = 0) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

function haversineKm(lat1, lng1, lat2, lng2) {
  const values = [lat1, lng1, lat2, lng2].map(Number);
  if (values.some(value => !Number.isFinite(value))) return 0;
  const [aLat, aLng, bLat, bLng] = values;
  const toRad = degree => (degree * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function dateAfter(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return ymd(date);
}

exports.fetchShops = async (req, res) => {
  const filter = { is_active: 1, is_deleted: 0 };
  if (req.params.city_id) filter.city_id = Number(req.params.city_id);
  const rows = await M.shops.find(filter).sort({ sqlId: -1 }).lean();
  return ok(res, 'Success', { shops: rows.map(shopRow) });
};

exports.fetchHomePageData = async (_req, res) => {
  const [cities, shopRows, bannerRows] = await Promise.all([
    M.cities.find({ is_active: 1, is_deleted: 0 }).lean(),
    M.shops.find({ is_active: 1, is_deleted: 0 }).sort({ sqlId: -1 }).lean(),
    M.banners.find({ is_active: 1, is_deleted: 0 }).sort({ sqlId: -1 }).lean()
  ]);
  return ok(res, 'Success', {
    cities: toPhpRows(cities),
    banners: bannerRows.map(b => ({ ...toPhpRow(b), image: asset('banners', b.image) })),
    shops: shopRows.map(shopRow)
  });
};

exports.getShopDetails = async (req, res) => {
  const id = Number(req.params.shop_id);
  const s = await M.shops.findOne({ sqlId: id }).lean();
  return ok(res, 'Success', { shop: s ? shopRow(s) : {} });
};

exports.fetchShopsByType = async (req, res) => {
  const is_fixed = Number(req.params.is_fixed);
  const rows = await M.shops.find({
    is_active: 1, is_deleted: 0, is_fixed_price: is_fixed
  }).sort({ sqlId: -1 }).lean();
  return ok(res, 'Success', { shops: rows.map(shopRow) });
};

exports.filterShops = async (req, res) => {
  try {
    const input = { ...req.query, ...req.body };
    const user_id = asNumber(input.user_id);
    const requestedDistance = asNumber(input.distance);
    const lat = asNumber(input.lat, 43.6532);
    const lng = asNumber(input.lng, -79.3832);

    const rows = await M.shops.find({ is_active: 1, is_deleted: 0 }).sort({ sqlId: -1 }).lean();
    const watchRows = user_id ? await M.watch_lists.find({ user_id }).lean() : [];
    const watchSet = new Set(watchRows.map(row => Number(row.store_id)));

    const shops = rows
      .map(row => {
        const shop = shopRow(row);
        const distance = haversineKm(lat, lng, row.lat, row.lng);
        shop.distance = Number(distance.toFixed(2));
        shop.time = Math.round((distance / 30) * 60);
        shop.is_in_watchlist = watchSet.has(Number(row.sqlId)) ? 1 : 0;
        return shop;
      })
      .filter(shop => !requestedDistance || shop.distance <= requestedDistance);

    return ok(res, 'list fetched successfully', { shops });
  } catch (err) {
    return res.json({ status: '0', message: 'Failed to filter shops', error: err.message });
  }
};

// ---------- Products ----------

async function attachPriceAndVariations(p, isFixedPrice, orderDate) {
  const out = toPhpRow(p);
  if (p.image) out.image = asset('products', p.image);
  let variations = [];

  if (p.has_variation === 1) {
    if (isFixedPrice === 0) {
      variations = await M.product_variations_date_prices.find({
        order_date: orderDate, product_id: p.sqlId
      }).lean();
    } else {
      variations = await M.product_variations.find({ product_id: p.sqlId }).lean();
    }
    out.variations = toPhpRows(variations);
    out.order_date = orderDate;
  } else {
    if (isFixedPrice === 0) {
      const dp = await M.product_date_prices.findOne({
        order_date: orderDate, product_id: p.sqlId
      }).lean();
      if (dp) {
        out.price = dp.price;
        out.highest_price = dp.highest_price;
        out.lowest_price = dp.lowest_price;
        out.current_price = dp.current_price;
        out.order_date = dp.order_date;
      } else {
        out.order_date = orderDate;
      }
    } else {
      out.order_date = orderDate;
    }
    out.variations = [];
  }
  return out;
}

async function shopIsFixed(shopId) {
  const s = await M.shops.findOne({ sqlId: Number(shopId) }).lean();
  return s && s.is_fixed_price === 1 ? 1 : 0;
}

exports.fetchProducts = async (req, res) => {
  const sub_category_id = Number(req.params.sub_category_id);
  const shop_id = Number(req.params.shop_id);
  const orderDate = (req.query.order_date && String(req.query.order_date)) || today();

  const isFixed = await shopIsFixed(shop_id);
  const rows = await M.products.find({ sub_category_id, shop_id }).sort({ sqlId: 1 }).lean();
  const products = await Promise.all(rows.map(p => attachPriceAndVariations(p, isFixed, orderDate)));
  return ok(res, 'Success', { products });
};

exports.fetchProductsNew = async (req, res) => {
  const user_id = Number(req.params.user_id);
  const sub_category_id = Number(req.params.sub_category_id);
  const shop_id = Number(req.params.shop_id);
  const orderDate = (req.query.order_date && String(req.query.order_date)) || today();

  const isFixed = await shopIsFixed(shop_id);
  const rows = await M.products.find({
    is_active: 1, is_deleted: 0, is_show: 1, sub_category_id, shop_id
  }).sort({ sqlId: 1 }).lean();

  const products = await Promise.all(rows.map(async (p) => {
    const out = await attachPriceAndVariations(p, isFixed, orderDate);

    // is_fav
    const fav = await M.favourites.findOne({ user_id, product_id: p.sqlId }).lean();
    out.is_fav = fav ? 1 : 0;

    // choice_of_alcohols / choice_of_mixtures (only when no variation)
    if (p.has_variation !== 1) {
      out.choice_of_alcohols = p.choice_of_alcohol_sub_category
        ? toPhpRows(await M.products.find({ shop_id, sub_category_id: p.choice_of_alcohol_sub_category }).lean())
        : [];
      out.choice_of_mixtures = p.choice_of_mixture_sub_category
        ? toPhpRows(await M.products.find({ shop_id, sub_category_id: p.choice_of_mixture_sub_category }).lean())
        : [];
    } else {
      out.choice_of_alcohols = [];
      out.choice_of_mixtures = [];
    }

    // current cart quantity
    out.quantity = 0;
    const cart = await M.carts.findOne({ user_id, product_id: p.sqlId }).lean();
    if (cart) out.quantity = cart.quantity;

    return out;
  }));

  return ok(res, 'Success', { products });
};

exports.fetchProductsForGuestUser = async (req, res) => {
  const sub_category_id = Number(req.params.sub_category_id);
  const shop_id = Number(req.params.shop_id);
  const orderDate = (req.query.order_date && String(req.query.order_date)) || today();
  const isFixed = await shopIsFixed(shop_id);
  const rows = await M.products.find({
    is_active: 1, is_deleted: 0, is_show: 1, sub_category_id, shop_id
  }).sort({ sqlId: 1 }).lean();
  const products = await Promise.all(rows.map(p => attachPriceAndVariations(p, isFixed, orderDate)));
  return ok(res, 'Success', { products });
};

exports.fetchFoodProducts = async (req, res) => {
  try {
    const category_id = Number(req.params.category_id);
    const shop_id = Number(req.params.shop_id);

    const subRows = await M.sub_categories.find({
      category_id,
      is_active: 1,
      is_deleted: 0
    }).lean();

    const sub_categories = await Promise.all(subRows.map(async sub => {
      const products = await M.products.find({
        sub_category_id: sub.sqlId,
        shop_id,
        is_active: 1,
        is_deleted: 0
      }).lean();

      return {
        ...toPhpRow(sub),
        image: asset('sub_categories', sub.image),
        products: products.map(product => ({
          ...toPhpRow(product),
          image: asset('products', product.image)
        }))
      };
    }));

    return ok(res, 'Success', { sub_categories });
  } catch (err) {
    return res.json({ status: '0', message: 'Failed to fetch food products', error: err.message });
  }
};

exports.fetchOtherProducts = async (req, res) => {
  const sub_category_id = Number(req.params.sub_category_id);
  const shop_id = Number(req.params.shop_id);
  const rows = await M.products.find({ sub_category_id, shop_id, is_active: 1, is_deleted: 0 }).lean();
  return ok(res, 'Success', { products: rows.map(p => ({ ...toPhpRow(p), image: asset('products', p.image) })) });
};

exports.fetchOtherProductsByCategory = async (req, res) => {
  const category_id = Number(req.params.category_id);
  const shop_id = Number(req.params.shop_id);
  const user_id = Number(req.params.user_id);
  const rows = await M.products.find({ category_id, shop_id, is_active: 1, is_deleted: 0 }).lean();
  const products = await Promise.all(rows.map(async p => {
    const out = toPhpRow(p);
    out.image = asset('products', p.image);
    if (user_id) {
      const fav = await M.favourites.findOne({ user_id, product_id: p.sqlId }).lean();
      out.is_fav = fav ? 1 : 0;
      const cart = await M.carts.findOne({ user_id, product_id: p.sqlId }).lean();
      out.quantity = cart ? cart.quantity : 0;
    }
    return out;
  }));
  return ok(res, 'Success', { products });
};

exports.fetchAllProducts = async (req, res) => {
  const shop_id = Number(req.params.shop_id);
  const rows = await M.products.find({ shop_id, is_active: 1, is_deleted: 0 }).lean();
  return ok(res, 'Success', { products: rows.map(p => ({ ...toPhpRow(p), image: asset('products', p.image) })) });
};

exports.fetchMistures = async (req, res) => {
  try {
    const shop_id = Number(req.params.shop_id);
    const rows = await M.products.find({
      shop_id,
      sub_category_id: 31,
      is_active: 1,
      is_deleted: 0
    }).lean();

    const choice_of_mixtures = rows.map(product => ({
      ...toPhpRow(product),
      image: asset('products', product.image)
    }));

    return ok(res, 'Success', {
      choice_of_mixtures,
      products: choice_of_mixtures
    });
  } catch (err) {
    return res.json({ status: '0', message: 'Failed to fetch mixtures', error: err.message });
  }
};

// fetchCategoriesByShop/:shop_id — categories that have at least one product
// in the given shop (PHP also nests products for the day).
exports.fetchCategoriesByShop = async (req, res) => {
  const shop_id = Number(req.params.shop_id);
  const orderDate = today();
  const isFixed = await shopIsFixed(shop_id);

  const cats = await M.categories.find({
    is_active: 1, is_deleted: 0, sqlId: { $ne: 10 }
  }).sort({ order_by: -1 }).lean();

  const out = [];
  for (const c of cats) {
    const prods = await M.products.find({
      category_id: c.sqlId, shop_id
    }).sort({ sqlId: 1 }).lean();
    if (!prods.length) continue;
    const products = await Promise.all(prods.map(p => attachPriceAndVariations(p, isFixed, orderDate)));
    const cat = toPhpRow(c);
    if (c.image) cat.image = asset('categories', c.image);
    cat.products = products;
    out.push(cat);
  }
  return ok(res, 'Success', { categories: out });
};

exports.categoryWiseShops = async (req, res) => {
  try {
    const sub_category_id = Number(req.params.id);
    const products = await M.products.find({
      sub_category_id,
      is_active: 1,
      is_deleted: 0
    }).select('shop_id').lean();

    const shopIds = [...new Set(products.map(product => Number(product.shop_id)).filter(Boolean))];
    const rows = await M.shops.find({
      sqlId: { $in: shopIds },
      is_active: 1,
      is_deleted: 0
    }).lean();

    return ok(res, 'Success', { shops: rows.map(shopRow) });
  } catch (err) {
    return res.json({ status: '0', message: 'Failed to fetch shops', error: err.message });
  }
};

exports.categoryWiseVaultShops = async (req, res) => {
  const id = Number(req.params.id);
  const rows = await M.vault_shops.find({ vault_category_id: id, is_active: 1, is_deleted: 0 }).lean();
  return ok(res, 'Success', { vault_shops: rows.map(s => ({ ...toPhpRow(s), image: asset('vault_shops', s.image) })) });
};

exports.productWiseDailyPrices = async (req, res) => {
  try {
    const product_id = Number(req.params.id);
    const dates = [dateAfter(0), dateAfter(1), dateAfter(2)];

    const [todayPrice, tomorrowPrice, dayAfterPrice, todayVariations, tomorrowVariations, dayAfterVariations] =
      await Promise.all([
        M.product_date_prices.findOne({ product_id, order_date: dates[0] }).lean(),
        M.product_date_prices.findOne({ product_id, order_date: dates[1] }).lean(),
        M.product_date_prices.findOne({ product_id, order_date: dates[2] }).lean(),
        M.product_variations_date_prices.find({ product_id, order_date: dates[0] }).lean(),
        M.product_variations_date_prices.find({ product_id, order_date: dates[1] }).lean(),
        M.product_variations_date_prices.find({ product_id, order_date: dates[2] }).lean()
      ]);

    const daily_prices = {
      today: todayPrice ? toPhpRow(todayPrice) : null,
      today_variations: toPhpRows(todayVariations),
      tomorrow: tomorrowPrice ? toPhpRow(tomorrowPrice) : null,
      tomorrow_variations: toPhpRows(tomorrowVariations),
      day_after: dayAfterPrice ? toPhpRow(dayAfterPrice) : null,
      day_after_variations: toPhpRows(dayAfterVariations)
    };

    return ok(res, 'Success', {
      daily_prices,
      prices: [daily_prices.today, daily_prices.tomorrow, daily_prices.day_after].filter(Boolean)
    });
  } catch (err) {
    return res.json({ status: '0', message: 'Failed to fetch daily prices', error: err.message });
  }
};

exports.getAllDataForSearch = async (_req, res) => {
  try {
    const grouped = await M.order_products.aggregate([
      {
        $group: {
          _id: '$product_name',
          sales_value: { $sum: { $multiply: ['$price', '$quantity'] } },
          total_unit: { $sum: '$quantity' },
          product_name: { $first: '$product_name' },
          product_id: { $first: '$product_id' },
          order_id: { $first: '$order_id' }
        }
      },
      { $sort: { sales_value: -1 } },
      { $limit: 10 }
    ]);

    const top_items = await Promise.all(grouped.map(async item => {
      const order = await M.orders.findOne({ sqlId: Number(item.order_id) }).lean();
      const shop = order ? await M.shops.findOne({ sqlId: Number(order.shop_id) }).lean() : null;
      return {
        sales_value: Number(item.sales_value || 0),
        total_unit: Number(item.total_unit || 0),
        product_name: item.product_name || '',
        product_id: Number(item.product_id || 0),
        order_id: Number(item.order_id || 0),
        shop_name: shop ? shop.name : ''
      };
    }));

    const [productRows, shopRows] = await Promise.all([
      M.products.find({ is_active: 1, is_deleted: 0 }).lean(),
      M.shops.find({ is_active: 1, is_deleted: 0 }).lean()
    ]);

    const shopMap = new Map(shopRows.map(shop => [Number(shop.sqlId), shop]));
    const all_items = productRows
      .filter(product => shopMap.has(Number(product.shop_id)))
      .map(product => ({
        ...toPhpRow(product),
        shop_name: shopMap.get(Number(product.shop_id)).name,
        image: asset('products', product.image)
      }));

    return ok(res, 'Success', {
      top_items,
      all_items,
      shops: shopRows.map(shopRow),
      products: all_items
    });
  } catch (err) {
    return res.json({ status: '0', message: 'Failed to fetch search data', error: err.message });
  }
};

exports.getSearchProducts = async (req, res) => {
  try {
    const keyword = String(req.body.keyword || req.query.keyword || '').trim();
    const filter = {
      category_id: 1,
      is_active: 1,
      is_deleted: 0,
      ...(keyword ? { name: { $regex: keyword, $options: 'i' } } : {})
    };

    const names = await M.products.distinct('name', filter);
    const products = names
      .filter(Boolean)
      .sort((a, b) => String(a).localeCompare(String(b)))
      .map(name => ({ name }));

    return ok(res, 'Success', { products });
  } catch (err) {
    return res.json({ status: '0', message: 'Failed to fetch search products', error: err.message });
  }
};

exports.restaurantTimeSlots = async (req, res) => {
  const shop_id = Number(req.body.shop_id || req.query.shop_id);
  const filter = { is_active: 1, is_deleted: 0 };
  if (shop_id) filter.shop_id = shop_id;
  const slots = await M.slots.find(filter).lean();
  return ok(res, 'Success', { slots: toPhpRows(slots) });
};

exports.searchRestaurantForTableBooking = async (req, res) => {
  try {
    const slot = String(req.body.slot || req.query.slot || '').trim();
    if (!slot) return res.json({ status: '0', message: 'slot is required' });

    const slots = await M.slots.find({
      start_time: { $gt: slot },
      end_time: { $gte: slot },
      is_active: 1,
      is_deleted: 0
    }).select('shop_id').lean();

    const shopIds = [...new Set(slots.map(row => Number(row.shop_id)).filter(Boolean))];
    const rows = await M.shops.find({
      sqlId: { $in: shopIds },
      is_active: 1,
      is_deleted: 0
    }).lean();

    return ok(res, 'Success', { shops: rows.map(shopRow) });
  } catch (err) {
    return res.json({ status: '0', message: 'Failed to search restaurants', error: err.message });
  }
};
