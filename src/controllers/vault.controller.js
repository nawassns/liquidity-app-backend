// Vault — categories, products, prices, cart, orders, redeems, renew.
const M = require('../models');
const { ok, fail, nextSqlId, toPhpRow, toPhpRows, asset } = require('../utils/helpers');

exports.fetchVaultCategories = async (_req, res) => {
  const rows = await M.vault_categories.find({ is_active: 1, is_deleted: 0 }).lean();
  return ok(res, 'Success', { vault_categories: toPhpRows(rows) });
};

exports.fetchVaultProducts = async (req, res) => {
  const filter = { is_active: 1, is_deleted: 0 };
  if (req.params.sub_category_id) filter.sub_category_id = Number(req.params.sub_category_id);
  const rows = await M.vault_products.find(filter).lean();
  const products = rows.map(p => ({ ...toPhpRow(p), image: asset('vault_products', p.image) }));
  return ok(res, 'Success', { vault_products: products });
};

exports.fetchVaultProductPrices = async (req, res) => {
  const product_id = Number(req.params.product_id);
  const rows = await M.vault_product_prices.find({ product_id, is_active: 1, is_deleted: 0 }).lean();
  return ok(res, 'Success', { prices: toPhpRows(rows) });
};

exports.addToVaultCart = async (req, res) => {
  try {
    const data = { ...req.body };
    if (!data.device_id || !data.product_id) return fail(res, 'device_id and product_id required');
    const filter = { device_id: String(data.device_id), product_id: Number(data.product_id), is_active: 1, is_deleted: 0 };
    const existing = await M.vault_carts.findOne(filter);
    if (existing) {
      Object.assign(existing, data);
      await existing.save();
    } else {
      data.sqlId = await nextSqlId('vault_carts', M.vault_carts);
      data.is_active = 1;
      data.is_deleted = 0;
      await M.vault_carts.create(data);
    }
    const items = await M.vault_carts.find({ device_id: data.device_id, is_active: 1, is_deleted: 0 }).lean();
    return ok(res, 'Item added to vault cart successfully', { cartItems: toPhpRows(items) });
  } catch (err) {
    return fail(res, 'Failed to add', { error: err.message });
  }
};

exports.deleteFromVaultCart = async (req, res) => {
  await M.vault_carts.deleteOne({ sqlId: Number(req.params.id) });
  return ok(res, 'Item deleted from vault cart');
};

exports.fetchVaultCartItems = async (req, res) => {
  const device_id = req.body.device_id || req.query.device_id;
  const items = await M.vault_carts.find({ device_id, is_active: 1, is_deleted: 0 }).lean();
  let total_quantity = 0, total_price = 0;
  for (const c of items) { total_quantity += c.quantity; total_price += c.quantity * c.price; }
  return ok(res, 'Success', { cartItems: toPhpRows(items), total_quantity, total_price });
};

exports.fetchVaultShops = async (req, res) => {
  const filter = { is_active: 1, is_deleted: 0 };
  if (req.params.vault_category_id) filter.vault_category_id = Number(req.params.vault_category_id);
  const rows = await M.vault_shops.find(filter).lean();
  const out = rows.map(s => ({ ...toPhpRow(s), image: asset('vault_shops', s.image) }));
  return ok(res, 'Success', { vault_shops: out });
};

exports.createVaultOrder = async (req, res) => {
  try {
    const data = { ...req.body };
    if (!data.user_id) return fail(res, 'user_id required');
    data.unique_id = 'LIQV-' + Math.floor(100000 + Math.random() * 900000);
    data.created_at = new Date();
    // Default 1-year validity
    const end = new Date();
    end.setFullYear(end.getFullYear() + 1);
    data.end_date = end;
    data.is_active = 1;
    data.is_deleted = 0;
    data.user_id = Number(data.user_id);
    data.sqlId = await nextSqlId('vault_orders', M.vault_orders);
    const order = await M.vault_orders.create(data);

    // Move vault cart -> vault_order_products
    const cart = await M.vault_carts.find({ device_id: data.device_id, is_active: 1, is_deleted: 0 }).lean();
    let total_amount = 0;
    for (const c of cart) {
      total_amount += Number(c.quantity || 0) * Number(c.price || 0);
      const opId = await nextSqlId('vault_order_products', M.vault_order_products);
      await M.vault_order_products.create({
        sqlId: opId,
        order_id: order.sqlId,
        product_id: c.product_id,
        product_name: c.product_name,
        vault_category_id: c.vault_category_id,
        price: c.price,
        quantity: c.quantity,
        user_id: data.user_id,
        order_date: new Date(),
        is_active: 1,
        is_deleted: 0
      });
    }
    await M.vault_orders.updateOne({ sqlId: order.sqlId }, { $set: { amount: total_amount, total_amount } });
    await M.vault_carts.deleteMany({ device_id: data.device_id });

    const fresh = await M.vault_orders.findOne({ sqlId: order.sqlId }).lean();
    return ok(res, 'Vault order placed successfully', { order: toPhpRow(fresh) });
  } catch (err) {
    return fail(res, 'Failed to create vault order', { error: err.message });
  }
};

exports.getVaultOrderList = async (req, res) => {
  const user_id = Number(req.params.user_id);
  const rows = await M.vault_orders.find({
    user_id, is_active: 1, is_deleted: 0
  }).sort({ sqlId: -1 }).lean();
  const orders = await Promise.all(rows.map(async o => {
    const out = toPhpRow(o);
    out.products = toPhpRows(await M.vault_order_products.find({
      order_id: o.sqlId, is_active: 1, is_deleted: 0
    }).lean());
    return out;
  }));
  return ok(res, 'Success', { vault_orders: orders, orders });
};

exports.fetchVaultOrderDetails = async (req, res) => {
  const order_id = Number(req.params.order_id);
  const o = await M.vault_orders.findOne({ sqlId: order_id }).lean();
  if (!o) return fail(res, 'Order not found');
  const out = toPhpRow(o);
  out.products = toPhpRows(await M.vault_order_products.find({
    order_id, is_active: 1, is_deleted: 0
  }).lean());
  return ok(res, 'Success', { vault_order: out, order: out });
};

exports.renewVault = async (req, res) => {
  const { amount } = req.body;
  const vault_order_id = Number(req.body.id || req.body.vault_order_id);
  const o = await M.vault_orders.findOne({ sqlId: vault_order_id });
  if (!o) return fail(res, 'Vault order not found');
  const newEnd = new Date(o.end_date || new Date());
  newEnd.setDate(newEnd.getDate() + 30);
  o.end_date = newEnd;
  o.has_renewed = 1;
  await o.save();
  const lid = await nextSqlId('vault_renew_logs', M.vault_renew_logs);
  await M.vault_renew_logs.create({
    sqlId: lid,
    vault_order_id: o.sqlId,
    amount: Number(amount || 0),
    created_at: new Date(),
    is_active: 1,
    is_deleted: 0
  });
  return ok(res, 'Vault renewed successfully', { end_date: o.end_date });
};

exports.fetchUserVaultItems = async (req, res) => {
  const user_id = Number(req.params.user_id);
  const orders = await M.vault_orders.find({ user_id, is_active: 1, is_deleted: 0 }).lean();
  const orderIds = orders.map(o => o.sqlId);
  const products = await M.vault_order_products.find({
    order_id: { $in: orderIds }, is_active: 1, is_deleted: 0
  }).lean();
  // subtract redeemed quantity
  const redeems = await M.vault_user_redeems.find({ user_id, is_active: 1, is_deleted: 0 }).lean();
  const redeemMap = {};
  for (const r of redeems) {
    redeemMap[r.order_id] = (redeemMap[r.order_id] || 0) + Number(r.quantiy || 0);
  }
  const out = products.map(p => {
    const remaining = Number(p.quantity || 0) - (redeemMap[p.sqlId] || 0);
    return { ...toPhpRow(p), remaining_quantity: Math.max(0, remaining) };
  });
  return ok(res, 'Success', { products: out, vault_items: out });
};

exports.fetchVaultUserRedeems = async (req, res) => {
  const user_id = Number(req.params.user_id);
  const rows = await M.vault_user_redeems.find({
    user_id, is_active: 1, is_deleted: 0
  }).sort({ sqlId: -1 }).lean();
  const redeems = toPhpRows(rows);
  return ok(res, 'Success', { vault_user_redeems: redeems, redeems });
};

exports.redeemItemFromVault = async (req, res) => {
  const data = { ...req.body };
  if (!data.user_id || !data.order_id) return fail(res, 'user_id and order_id required');
  const sqlId = await nextSqlId('vault_user_redeems', M.vault_user_redeems);
  const row = await M.vault_user_redeems.create({
    sqlId,
    user_id: Number(data.user_id),
    order_id: Number(data.order_id),
    quantiy: Number(data.quantity || 1),
    shop_id: Number(data.shop_id || 0),
    redeem_date: new Date(),
    redeem_time: new Date().toTimeString().slice(0, 8),
    is_active: 1,
    is_deleted: 0
  });
  return ok(res, 'Item redeemed successfully', { redeem: toPhpRow(row) });
};

exports.deleteVaultHistory = async (req, res) => {
  await M.vault_orders.updateOne({ sqlId: Number(req.params.id) }, { $set: { is_deleted: 1 } });
  return ok(res, 'Vault history deleted');
};
