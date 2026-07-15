// Cart controllers — `carts` (logged-in) and `temp_carts` (guest/device).
const M = require('../models');
const { ok, fail, nextSqlId, toPhpRow, toPhpRows, asset } = require('../utils/helpers');

// Helper: pick a value from req body field; supports plain string OR array
// (frontend sends bulk form-urlencoded arrays like cartProductIds[]).
function pick(v, i = 0) {
  if (v == null) return '';
  if (Array.isArray(v)) return v[i] != null ? v[i] : '';
  return v;
}
function asArray(v) {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

function splitValues(value) {
  if (value == null) return [];
  if (Array.isArray(value)) return value;
  return String(value).split('*');
}

function legacyBulkItems(body, includeUser) {
  if (Array.isArray(body.items)) return body.items.map(item => ({ ...item }));

  const ids = splitValues(body.cartProductIds);
  const names = splitValues(body.cartProductsNames);
  const prices = splitValues(body.cartProductPrices);
  const quantities = splitValues(body.cartQuantities);
  const liquors = splitValues(body.cartIsLiquors);
  const units = splitValues(body.units);
  const alcohols = splitValues(body.choice_of_alcohol_names ?? body.choice_of_alcohol_name);
  const mixers = splitValues(body.choice_of_mixer_names ?? body.choice_of_mixer_name);
  const doubles = splitValues(body.is_double_shots ?? body.is_double_shot);
  const doublePrices = splitValues(body.double_shot_prices ?? body.double_shot_price);
  const instructions = splitValues(body.special_instructions ?? body.special_instruction);
  const shotCounts = splitValues(body.shot_count);

  return ids.map((productId, index) => ({
    ...(includeUser ? { user_id: Number(body.user_id || 0) } : {}),
    device_id: String(body.device_id || ''),
    product_id: Number(productId || 0),
    product_name: String(names[index] || ''),
    price: Number(prices[index] || 0),
    quantity: Number(quantities[index] || 0),
    is_liquor: Number(liquors[index] || 0),
    unit: String(units[index] || ''),
    choice_of_alcohol_name: String(alcohols[index] || ''),
    choice_of_mixer_name: String(mixers[index] || ''),
    is_double_shot: Number(doubles[index] || 0),
    double_shot_price: Number(doublePrices[index] || 0),
    special_instruction: String(instructions[index] || ''),
    shot_count: Number(shotCounts[index] || 0)
  })).filter(item => item.product_id);
}

function totals(items) {
  let total_quantity = 0;
  let total_price = 0;
  for (const c of items) {
    total_quantity += Number(c.quantity || 0);
    total_price += Number(c.quantity || 0) * Number(c.price || 0);
  }
  return { total_quantity, total_price };
}

async function listCart(user_id) {
  return M.carts.find({ user_id: Number(user_id), is_active: 1, is_deleted: 0 }).lean();
}
async function listTempCart(device_id) {
  return M.temp_carts.find({ device_id: String(device_id), is_active: 1, is_deleted: 0 }).lean();
}

// --- carts (user-bound) ---

exports.addToCart = async (req, res) => {
  try {
    const b = req.body || {};

    // -------- Bulk / BFF form-style payload --------
    // The Next.js checkout frontend sends form-urlencoded fields named
    // cartProductIds, cartProductsNames, cartProductPrices, cartQuantities,
    // cartIsLiquors, units, choice_of_alcohol_name, choice_of_mixer_name,
    // is_double_shot, double_shot_price, shot_count, special_instruction,
    // each one a single value OR an array of values (one per item).
    // We detect that format by the `cartProductIds` key.
    if (b.cartProductIds != null) {
      const ids = asArray(b.cartProductIds);
      const cartItems = [];
      for (let i = 0; i < ids.length; i++) {
        const productId = Number(pick(b.cartProductIds, i));
        if (!productId) continue;
        const item = {
          user_id: Number(b.user_id || 0),
          device_id: String(b.device_id || ''),
          product_id: productId,
          product_name: String(pick(b.cartProductsNames, i)),
          price: Number(pick(b.cartProductPrices, i) || 0),
          quantity: Number(pick(b.cartQuantities, i) || 0),
          is_liquor: Number(pick(b.cartIsLiquors, i) || 0),
          unit: String(pick(b.units, i) || ''),
          choice_of_alcohol_name: String(pick(b.choice_of_alcohol_name, i) || ''),
          choice_of_mixer_name: String(pick(b.choice_of_mixer_name, i) || ''),
          is_double_shot: Number(pick(b.is_double_shot, i) || 0),
          double_shot_price: Number(pick(b.double_shot_price, i) || 0),
          shot_count: Number(pick(b.shot_count, i) || 0),
          special_instruction: String(pick(b.special_instruction, i) || ''),
          is_active: 1,
          is_deleted: 0
        };

        // Same-product upsert — match by user_id+product_id (logged in) OR
        // device_id+product_id (guest).
        const filter = item.user_id
          ? { user_id: item.user_id, product_id: productId, is_active: 1, is_deleted: 0 }
          : { device_id: item.device_id, product_id: productId, is_active: 1, is_deleted: 0 };

        const Model = item.user_id ? M.carts : M.temp_carts;
        const existing = await Model.findOne(filter);
        if (existing) {
          Object.assign(existing, item);
          await existing.save();
        } else {
          item.sqlId = await nextSqlId(item.user_id ? 'carts' : 'temp_carts', Model);
          await Model.create(item);
        }
        cartItems.push(item);
      }
      // Return latest snapshot
      const snapshot = b.user_id
        ? await listCart(b.user_id)
        : await listTempCart(b.device_id);
      return ok(res, 'Item has been added to cart successfully', {
        cartItems: toPhpRows(snapshot),
        ...totals(snapshot)
      });
    }

    // -------- Original PHP single-item JSON payload --------
    const data = { ...b };
    if (!data.user_id || !data.product_id) return fail(res, 'user_id and product_id required');

    const filter = {
      user_id: Number(data.user_id),
      product_id: Number(data.product_id),
      is_active: 1,
      is_deleted: 0
    };
    const existing = await M.carts.findOne(filter);
    let message;
    if (existing) {
      Object.assign(existing, data, { user_id: filter.user_id, product_id: filter.product_id });
      await existing.save();
      message = 'Item has been updated in cart successfully';
    } else {
      data.user_id = Number(data.user_id);
      data.product_id = Number(data.product_id);
      data.is_active = 1;
      data.is_deleted = 0;
      data.sqlId = await nextSqlId('carts', M.carts);
      await M.carts.create(data);
      message = 'Item has been added to cart successfully';
    }
    const cartItems = await listCart(data.user_id);
    return ok(res, message, { cartItems: toPhpRows(cartItems), ...totals(cartItems) });
  } catch (err) {
    return fail(res, 'Failed to add to cart', { error: err.message });
  }
};

// Unified BFF getter — returns cart by user_id (preferred) or device_id.
exports.getCart = async (req, res) => {
  const user_id = Number(req.body.user_id || req.query.user_id || 0);
  const device_id = req.body.device_id || req.query.device_id || '';
  let items = [];
  if (user_id) {
    items = await listCart(user_id);
  } else if (device_id) {
    items = await listTempCart(device_id);
  }
  return ok(res, 'Success', { cartItems: toPhpRows(items), ...totals(items) });
};

// Unified BFF clearer — removes everything from carts AND temp_carts.
exports.deleteAllCartItems = async (req, res) => {
  const user_id = Number(req.body.user_id || req.query.user_id || 0);
  const device_id = req.body.device_id || req.query.device_id || '';
  if (user_id) await M.carts.deleteMany({ user_id });
  if (device_id) {
    await M.carts.deleteMany({ device_id });
    await M.temp_carts.deleteMany({ device_id });
  }
  return ok(res, 'All cart items deleted');
};

exports.getCartDetails = async (req, res) => {
  // PHP getCartDetails uses device_id but reads from carts table
  const device_id = req.body.device_id || req.query.device_id;
  const items = await M.carts.find({ device_id, is_active: 1, is_deleted: 0 }).lean();
  return ok(res, 'Success', { cartItems: toPhpRows(items), ...totals(items) });
};

exports.getCartDetailsForUser = async (req, res) => {
  const user_id = Number(req.body.user_id || req.query.user_id);
  const items = await listCart(user_id);
  return ok(res, 'Success', { cartItems: toPhpRows(items), ...totals(items) });
};

exports.deleteFromCart = async (req, res) => {
  await M.carts.deleteOne({ sqlId: Number(req.params.id) });
  return ok(res, 'This item successfully deleted from cart');
};

exports.updateCartData = async (req, res) => {
  const { id, quantity } = req.body;
  await M.carts.updateOne({ sqlId: Number(id) }, { $set: { quantity: Number(quantity) } });
  return ok(res, 'This item successfully updated in cart');
};

exports.clearCart = async (req, res) => {
  await M.carts.deleteMany({ device_id: req.params.device_id });
  return ok(res, 'Success');
};

exports.clearCartForUser = async (req, res) => {
  await M.carts.deleteMany({ user_id: Number(req.params.user_id) });
  return ok(res, 'Success');
};

exports.addMultipleCartItems = async (req, res) => {
  try {
    const items = legacyBulkItems(req.body || {}, true);
    if (!items.length) return fail(res, 'No cart items provided');

    for (const item of items) {
      item.user_id = Number(item.user_id || req.body.user_id || 0);
      item.device_id = String(item.device_id || req.body.device_id || '');
      item.sqlId = await nextSqlId('carts', M.carts);
      item.is_active = 1;
      item.is_deleted = 0;
      await M.carts.create(item);
    }

    return ok(res, 'Items has been added to cart successfully');
  } catch (err) {
    return fail(res, 'Failed to add cart items', { error: err.message });
  }
};

exports.compareProduct = async (req, res) => {
  try {
    const order_date = String(req.body.order_date || new Date().toISOString().slice(0, 10));
    const productName = String(req.body.product_name || '').trim();
    const rawIds = Array.isArray(req.body.product_ids)
      ? req.body.product_ids
      : String(req.body.product_ids || '').split(',').filter(Boolean);
    const ids = rawIds.map(Number).filter(Boolean);

    const productFilter = productName
      ? { name: productName }
      : { sqlId: { $in: ids } };

    const rows = await M.products.find(productFilter).lean();
    const products = [];

    for (const product of rows) {
      const shop = await M.shops.findOne({
        sqlId: Number(product.shop_id),
        is_active: 1,
        is_deleted: 0
      }).lean();
      if (!shop) continue;

      const item = {
        ...toPhpRow(product),
        image: asset('products', product.image),
        shop: {
          ...toPhpRow(shop),
          image: asset('shops', shop.image)
        }
      };

      if (Number(product.has_variation) === 1) {
        item.order_date = order_date;
        item.variations = toPhpRows(await M.product_variations_date_prices.find({
          product_id: product.sqlId,
          order_date
        }).lean());
      } else {
        const price = await M.product_date_prices.findOne({
          product_id: product.sqlId,
          order_date
        }).lean();
        if (price) {
          item.price = price.price;
          item.highest_price = price.highest_price;
          item.lowest_price = price.lowest_price;
          item.current_price = price.current_price;
          item.order_date = price.order_date;
        } else {
          item.order_date = order_date;
        }
        item.variations = [];
      }

      products.push(item);
    }

    return ok(res, 'Success', { products });
  } catch (err) {
    return fail(res, 'Failed to compare products', { error: err.message });
  }
};

// --- temp_carts (device-bound, guest) ---

exports.addToTempCart = async (req, res) => {
  try {
    const data = { ...req.body };
    if (!data.device_id || !data.product_id) return fail(res, 'device_id and product_id required');

    const filter = {
      device_id: String(data.device_id),
      product_id: Number(data.product_id),
      is_active: 1,
      is_deleted: 0
    };
    const existing = await M.temp_carts.findOne(filter);
    let message;
    if (existing) {
      Object.assign(existing, data, { device_id: filter.device_id, product_id: filter.product_id });
      await existing.save();
      message = 'Item has been updated in cart successfully';
    } else {
      data.device_id = String(data.device_id);
      data.product_id = Number(data.product_id);
      data.is_active = 1;
      data.is_deleted = 0;
      data.sqlId = await nextSqlId('temp_carts', M.temp_carts);
      await M.temp_carts.create(data);
      message = 'Item has been added to cart successfully';
    }
    const cartItems = await listTempCart(data.device_id);
    return ok(res, message, { cartItems: toPhpRows(cartItems), ...totals(cartItems) });
  } catch (err) {
    return fail(res, 'Failed to add to cart', { error: err.message });
  }
};

exports.getTempCartDetailsForUser = async (req, res) => {
  const device_id = req.body.device_id || req.query.device_id;
  const items = await listTempCart(device_id);
  return ok(res, 'Success', { cartItems: toPhpRows(items), ...totals(items) });
};

exports.deleteFromTempCart = async (req, res) => {
  await M.temp_carts.deleteOne({ sqlId: Number(req.params.id) });
  return ok(res, 'This item successfully deleted from cart');
};

exports.updateTempCartData = async (req, res) => {
  const { id, quantity } = req.body;
  await M.temp_carts.updateOne({ sqlId: Number(id) }, { $set: { quantity: Number(quantity) } });
  return ok(res, 'This item successfully updated in cart');
};

exports.transferFromTempCart = async (req, res) => {
  const { device_id, user_id } = req.body;
  const items = await listTempCart(device_id);
  let total_quantity = 0;
  let total_price = 0;
  for (const c of items) {
    total_quantity += Number(c.quantity || 0);
    total_price += Number(c.quantity || 0) * Number(c.price || 0);
    const sqlId = await nextSqlId('carts', M.carts);
    await M.carts.create({
      sqlId,
      user_id: Number(user_id),
      device_id,
      product_id: c.product_id,
      product_name: c.product_name,
      price: c.price,
      quantity: c.quantity,
      is_liquor: c.is_liquor,
      unit: c.unit,
      choice_of_alcohol_name: c.choice_of_alcohol_name,
      choice_of_mixer_name: c.choice_of_mixer_name,
      is_double_shot: c.is_double_shot,
      double_shot_price: c.double_shot_price,
      special_instruction: c.special_instruction,
      shot_count: c.shot_count,
      is_active: 1
    });
  }
  return ok(res, 'Items has been added to cart successfully', { total_quantity, total_price });
};

exports.clearTempCart = async (req, res) => {
  await M.temp_carts.deleteMany({ device_id: req.params.device_id });
  return ok(res, 'Success');
};

exports.addMultipleTempCartItems = async (req, res) => {
  try {
    const items = legacyBulkItems(req.body || {}, false);
    if (!items.length) return fail(res, 'No cart items provided');

    for (const item of items) {
      item.device_id = String(item.device_id || req.body.device_id || '');
      item.sqlId = await nextSqlId('temp_carts', M.temp_carts);
      item.is_active = 1;
      item.is_deleted = 0;
      await M.temp_carts.create(item);
    }

    return ok(res, 'Items has been added to cart successfully');
  } catch (err) {
    return fail(res, 'Failed to add temporary cart items', { error: err.message });
  }
};
