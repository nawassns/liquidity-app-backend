// Order controllers — createOrder, orderList, orderDetails, cancelOrder,
// reOrder, deleteOrderHistory, checkOrderStatus, checkCancellationCharge,
// myRecenntOrdersShopWise, updateOutletReceivablePayment.
const M = require('../models');
const square = require('../utils/square');
const { ok, fail, nextSqlId, toPhpRow, toPhpRows, asset } = require('../utils/helpers');

async function shopRow(shop_id) {
  const s = await M.shops.findOne({ sqlId: Number(shop_id) }).lean();
  if (!s) return {};
  const out = toPhpRow(s);
  out.image = asset('shops', s.image);
  return out;
}

exports.createOrder = async (req, res) => {
  try {
    const data = { ...req.body };
    const shop_id = Number(data.shop_id);
    const tips = Number(data.tips || 0);
    const wallet_amount = Number(data.wallet_amount || 0);
    if (!shop_id || !data.user_id) return fail(res, 'user_id and shop_id are required');

    // Look up shop tax/commission/fixed-price
    const shop = await M.shops.findOne({ sqlId: shop_id }).lean();
    const tax_rate = shop ? Number(shop.tax_rate || 0) : 0;
    const commission_rate = shop ? Number(shop.commission_rate || 0) : 0;
    const odte = data.order_date || new Date().toISOString().slice(0, 10);

    data.unique_id = 'LIQ-' + Math.floor(100000 + Math.random() * 900000);
    data.created_at = new Date();
    data.is_active = 1;
    data.is_deleted = 0;
    data.user_id = Number(data.user_id);
    data.shop_id = shop_id;
    data.sqlId = await nextSqlId('orders', M.orders);
    const orderRow = await M.orders.create(data);
    const order_id = orderRow.sqlId;

    // Move user cart -> order_products
    const cartItems = await M.carts.find({
      user_id: data.user_id, is_active: 1, is_deleted: 0
    }).lean();

    let total_price = 0;
    const orderItems = [];

    for (const c of cartItems) {
      total_price += Number(c.quantity || 0) * Number(c.price || 0);

      const opId = await nextSqlId('order_products', M.order_products);
      await M.order_products.create({
        sqlId: opId,
        order_id,
        user_id: data.user_id,
        product_id: c.product_id,
        product_name: c.product_name,
        choice_of_alcohol_name: c.choice_of_alcohol_name,
        choice_of_mixer_name: c.choice_of_mixer_name,
        is_double_shot: c.is_double_shot,
        double_shot_price: c.double_shot_price,
        shot_count: c.shot_count,
        special_instruction: c.special_instruction,
        unit: c.unit,
        price: c.price,
        quantity: c.quantity,
        order_date: new Date(),
        shop_id,
        is_liquor: c.is_liquor,
        is_active: 1,
        is_deleted: 0
      });

      // Update last_ordered_quantity on date-prices rows
      if (c.product_id) {
        const product = await M.products.findOne({ sqlId: c.product_id }).lean();
        if (product) {
          if (product.has_variation === 0) {
            await M.product_date_prices.updateOne(
              { order_date: odte, product_id: c.product_id },
              { $set: { last_ordered_quantity: c.quantity } }
            );
          } else {
            await M.product_variations_date_prices.updateOne(
              { order_date: odte, product_id: c.product_id },
              { $set: { last_ordered_quantity: c.quantity } }
            );
          }
        }
      }

      orderItems.push({
        name: 'LIQ-' + (c.product_name || ''),
        quantity: String(c.quantity || 0),
        note: c.special_instruction || '',
        base_price_money: { amount: Math.round(Number(c.price || 0) * 100), currency: 'CAD' }
      });
    }

    // Square (stub by default)
    const customer = await square.createCustomer({
      given_name: data.name || '',
      family_name: '',
      email_address: data.email || '',
      phone_number: '+1' + (data.mobile || '')
    });
    const customerId = customer && customer.customer ? customer.customer.id : null;

    const sqOrder = await square.createOrder({
      order: {
        location_id: 'LV3CX2CNHMPAS',
        customer_id: customerId,
        line_items: orderItems,
        fulfillments: [{
          type: 'PICKUP',
          state: 'PROPOSED',
          pickup_details: { recipient: { display_name: data.name || '' }, schedule_type: 'ASAP' }
        }]
      },
      idempotency_key: 'liq_' + Date.now() + '_' + order_id
    });
    const sqOrderId = sqOrder && sqOrder.order ? sqOrder.order.id : '';

    await M.orders.updateOne({ sqlId: order_id }, { $set: { sqaure_order_id: sqOrderId } });

    await square.createPayment({
      idempotency_key: 'liqp_' + Date.now() + '_' + order_id,
      amount_money: { amount: Math.round(total_price * 100), currency: 'CAD' },
      source_id: 'EXTERNAL',
      external_details: { type: 'SQUARE_CASH', source: 'In-store Cash Payment' },
      order_id: sqOrderId,
      location_id: 'LV3CX2CNHMPAS'
    });

    const tax_amount = (total_price * tax_rate) / 100;
    const total_amount = total_price + tax_amount + tips;

    await M.orders.updateOne({ sqlId: order_id }, {
      $set: {
        amount: total_price,
        tax_amount,
        total_amount,
        outlet_commission_rate: commission_rate,
        outlet_commission_amount: (total_price * commission_rate) / 100
      }
    });

    // Wallet debit if user paid from wallet
    if (wallet_amount > 0) {
      const wId = await nextSqlId('wallets', M.wallets);
      await M.wallets.create({
        sqlId: wId,
        user_id: data.user_id,
        type: 2,
        amount: wallet_amount,
        transaction_id: String(Date.now()),
        date_time: new Date(),
        status: 1,
        is_active: 1,
        order_id
      });
    }

    // 5% bonus credit for orders > 100
    if (total_price > 100) {
      const bonus = Math.floor((total_price * 5) / 100);
      const wId = await nextSqlId('wallets', M.wallets);
      await M.wallets.create({
        sqlId: wId,
        user_id: data.user_id,
        type: 1,
        credit_type: 2,
        date_time: new Date(),
        amount: bonus,
        status: 1,
        transaction_id: String(Date.now() + 1),
        is_active: 1,
        is_deleted: 0
      });
    }

    // Outlet ledger entry
    const ledgerId = await nextSqlId('outlet_ledger', M.outlet_ledger);
    await M.outlet_ledger.create({
      sqlId: ledgerId,
      order_id: data.unique_id,
      shop_id,
      amount: (total_price * commission_rate) / 100,
      type: 2,
      note: 'Commission for order',
      created_at: new Date(),
      is_active: 1,
      is_deleted: 0
    });

    // Clear user cart
    await M.carts.deleteMany({ user_id: data.user_id });

    const created = await M.orders.findOne({ sqlId: order_id }).lean();
    return ok(res, 'Order placed successfully', {
      order_id,
      unique_id: created.unique_id,
      sqaure_order_id: sqOrderId,
      order: toPhpRow(created)
    });
  } catch (err) {
    console.error('createOrder error:', err);
    return fail(res, 'Failed to create order', { error: err.message });
  }
};

exports.orderList = async (req, res) => {
  const user_id = Number(req.params.user_id);

  // Auto-abandon stale pending orders (>= 600s like PHP)
  const stale = await M.orders.find({
    user_id, status: { $in: [0, 1] }, is_active: 1, is_deleted: 0
  }).lean();
  const now = Date.now();
  for (const po of stale) {
    const t = po.created_at ? new Date(po.created_at).getTime() : null;
    if (t && (now - t) / 1000 >= 600) {
      await M.orders.updateOne({ sqlId: po.sqlId }, { $set: { status: 2 } });
    }
  }

  const rows = await M.orders.find({
    user_id, is_active: 1, deleted_by_user: 0, is_deleted: 0
  }).sort({ sqlId: -1 }).lean();

  const orders = await Promise.all(rows.map(async o => {
    const out = toPhpRow(o);
    out.products = toPhpRows(await M.order_products.find({
      order_id: o.sqlId, is_active: 1, is_deleted: 0
    }).lean());
    out.shop = await shopRow(o.shop_id);
    return out;
  }));
  return ok(res, 'Success', { orders });
};

exports.orderDetails = async (req, res) => {
  const id = Number(req.params.order_id);
  const o = await M.orders.findOne({ sqlId: id, is_active: 1, is_deleted: 0 }).lean();
  if (!o) return fail(res, 'Order not found');
  const out = toPhpRow(o);
  out.products = toPhpRows(await M.order_products.find({
    order_id: id, is_active: 1, is_deleted: 0
  }).lean());
  out.shop = await shopRow(o.shop_id);
  return ok(res, 'Success', { order: out });
};

exports.cancelOrder = async (req, res) => {
  const { id, cancellation_reason } = req.body;
  const o = await M.orders.findOne({ sqlId: Number(id) });
  if (!o) return fail(res, 'Order not found');
  o.status = 4;
  o.cancellation_reason = cancellation_reason || '';
  await o.save();
  // Log cancellation
  const cId = await nextSqlId('order_cancellation', M.order_cancellation);
  await M.order_cancellation.create({
    sqlId: cId,
    order_id: o.unique_id,
    cancellation_reason: cancellation_reason || '',
    cancellation_charge: 0,
    created_at: new Date(),
    is_active: 1,
    is_deleted: 0
  });
  return ok(res, 'Order cancelled successfully');
};

exports.checkCancellationCharge = async (req, res) => {
  const id = Number(req.params.id);
  const o = await M.orders.findOne({ sqlId: id }).lean();
  if (!o) return fail(res, 'Order not found');
  // PHP-compatible cancellation slabs based on time remaining.
  // Pending/unaccepted orders can be cancelled without charge.
  let chargePercent = 0;
  const orderTime = o.order_date ? new Date(o.order_date).getTime() : NaN;
  const createdTime = o.created_at ? new Date(o.created_at).getTime() : NaN;
  const now = Date.now();
  const minutesSinceCreated = Number.isFinite(createdTime) ? (now - createdTime) / 60000 : 0;
  const minutesToOrder = Number.isFinite(orderTime) ? (orderTime - now) / 60000 : Infinity;

  if (minutesSinceCreated > 2 && Number(o.status) === 1) {
    if (minutesToOrder > 60) chargePercent = 25;
    else if (minutesToOrder >= 30) chargePercent = 50;
    else chargePercent = 100;
  }

  const baseAmount = Number(o.total_amount || o.amount || 0);
  const charge = Number(((baseAmount * chargePercent) / 100).toFixed(2));
  return ok(res, 'Success', {
    cancellation_charge: charge,
    cancellation_charge_percentage: chargePercent,
    order: toPhpRow(o)
  });
};

exports.deleteOrderHistory = async (req, res) => {
  await M.orders.updateOne({ sqlId: Number(req.params.id) }, { $set: { deleted_by_user: 1 } });
  return ok(res, 'Order history deleted');
};

exports.checkOrderStatus = async (req, res) => {
  const o = await M.orders.findOne({ sqlId: Number(req.params.id) }).lean();
  if (!o) return fail(res, 'Order not found');
  return ok(res, 'Success', { order_status: o.status, order: toPhpRow(o) });
};

exports.reOrder = async (req, res) => {
  const order_id = Number(req.params.order_id);
  const o = await M.orders.findOne({ sqlId: order_id }).lean();
  if (!o) return fail(res, 'Order not found');
  const items = await M.order_products.find({ order_id, is_active: 1, is_deleted: 0 }).lean();

  // re-add to cart
  await M.carts.deleteMany({ user_id: o.user_id });
  for (const it of items) {
    const cId = await nextSqlId('carts', M.carts);
    await M.carts.create({
      sqlId: cId,
      user_id: o.user_id,
      product_id: it.product_id,
      product_name: it.product_name,
      price: it.price,
      quantity: it.quantity,
      unit: it.unit,
      is_liquor: it.is_liquor,
      is_active: 1,
      is_deleted: 0
    });
  }
  return ok(res, 'Items added to cart successfully', { count: items.length });
};

exports.myRecenntOrdersShopWise = async (req, res) => {
  const user_id = Number(req.params.user_id);
  const shop_id = Number(req.params.shop_id);
  const rows = await M.orders.find({ user_id, shop_id, is_active: 1, is_deleted: 0 })
    .sort({ sqlId: -1 }).limit(10).lean();
  return ok(res, 'Success', { orders: toPhpRows(rows) });
};

exports.updateOutletReceivablePayment = async (req, res) => {
  const shop_id = Number(req.params.shop_id);
  await M.outlet_ledger.updateMany({ shop_id, is_deleted: 0 }, { $set: { is_active: 0 } });
  return ok(res, 'Outlet receivables updated');
};
