// Minimal seeder — populates a few rows in the shared sql_* collections so
// the customer-app backend has something to serve. Safe to re-run; existing
// rows (matched by sqlId) are NOT duplicated.
require('dotenv').config();
const mongoose = require('mongoose');
const M = require('../models');
const { md5 } = require('../utils/helpers');

async function upsert(model, sqlId, doc) {
  await model.updateOne({ sqlId }, { $set: { sqlId, ...doc } }, { upsert: true });
}

async function run() {
  await mongoose.connect(process.env.MONGO_URL, { dbName: process.env.DB_NAME });
  console.log('Connected to', process.env.DB_NAME);

  // Cities
  await upsert(M.cities, 1, { name: 'Toronto', is_active: 1, is_deleted: 0 });
  await upsert(M.cities, 2, { name: 'Mumbai', is_active: 1, is_deleted: 0 });

  // Categories
  await upsert(M.categories, 1, { name: 'Liquor', image: 'liquor.png', order_by: 10, is_active: 1, is_deleted: 0 });
  await upsert(M.categories, 2, { name: 'Food', image: 'food.png', order_by: 9, is_active: 1, is_deleted: 0 });
  await upsert(M.categories, 3, { name: 'Mocktails', image: 'mock.png', order_by: 8, is_active: 1, is_deleted: 0 });

  // Sub categories
  await upsert(M.sub_categories, 1, { name: 'Whiskey', unit_name: 'shot', image: 'whiskey.png', category_id: 1, is_active: 1, is_deleted: 0 });
  await upsert(M.sub_categories, 2, { name: 'Vodka', unit_name: 'shot', image: 'vodka.png', category_id: 1, is_active: 1, is_deleted: 0 });
  await upsert(M.sub_categories, 3, { name: 'Mixers', unit_name: 'glass', image: 'mix.png', category_id: 3, is_active: 1, is_deleted: 0 });

  // Banners
  await upsert(M.banners, 1, { image: 'banner1.jpg', redirect_link: '', is_active: 1, is_deleted: 0 });

  // Shops (outlets) — sqlId 34 matches the test outlet referenced in the live app
  await upsert(M.shops, 34, {
    name: 'Liquidity Bar — Demo',
    image: 'demo-bar.jpg',
    address: '123 King St W, Toronto',
    lat: 43.6486, lng: -79.3850,
    city_id: 1,
    email: 'demo-bar@liquidityapp.com',
    phone: '4165551234',
    rating: 4.5,
    is_fixed_price: 1,
    start_time: '11:00', end_time: '23:00',
    opening_time: '11:00', close_time: '23:00',
    tax_rate: 13, commission_rate: 25,
    is_open: 1, is_active: 1, is_deleted: 0
  });

  // Products at shop 34
  await upsert(M.products, 1001, {
    category_id: 1, sub_category_id: 1, shop_id: 34,
    name: 'Jack Daniel\'s', description: 'Tennessee whiskey',
    image: 'jd.png',
    has_variation: 0,
    price: 12, highest_price: 15, lowest_price: 10, current_price: 12,
    stock_count: 50, stock_alert: 5,
    is_active: 1, is_deleted: 0, is_show: 1
  });
  await upsert(M.products, 1002, {
    category_id: 1, sub_category_id: 2, shop_id: 34,
    name: 'Absolut Vodka', description: 'Premium vodka',
    image: 'absolut.png',
    has_variation: 0,
    price: 10, highest_price: 13, lowest_price: 9, current_price: 10,
    stock_count: 60, stock_alert: 5,
    is_active: 1, is_deleted: 0, is_show: 1
  });
  await upsert(M.products, 1003, {
    category_id: 3, sub_category_id: 3, shop_id: 34,
    name: 'Coca-Cola', description: 'Mixer',
    image: 'cola.png',
    has_variation: 0,
    price: 3, highest_price: 4, lowest_price: 2, current_price: 3,
    stock_count: 100, stock_alert: 10,
    is_active: 1, is_deleted: 0, is_show: 1
  });

  // Vault categories + product
  await upsert(M.vault_categories, 1, { name: 'Premium Whiskey', is_active: 1, is_deleted: 0 });
  await upsert(M.vault_products, 5001, { name: 'Macallan 12', image: 'mac12.png', category_id: 1, sub_category_id: 1, is_active: 1, is_deleted: 0 });
  await upsert(M.vault_product_prices, 6001, { product_id: 5001, vault_category_id: 1, price: 250, is_active: 1, is_deleted: 0 });
  await upsert(M.vault_shops, 7001, { vault_category_id: 1, name: 'Liquidity Vault Bar', image: 'vault-bar.jpg', address: '123 Main', email: 'vault@liquidity.com', phone: '4165551234', rating: 4.7, main_shop_id: 34, is_active: 1, is_deleted: 0 });

  // Demo customer  (email/password works for /api/userLogin)
  const demoEmail = 'demo@liquidity.com';
  const demo = await M.users.findOne({ email: demoEmail });
  if (!demo) {
    await upsert(M.users, 9001, {
      name: 'Demo User',
      email: demoEmail,
      mobile: '9999999999',
      password: md5('demo123'),
      is_active: 1,
      is_verified: 1,
      otp: 123456,
      referral_code: 'LIQDEMO1',
      created_at: new Date()
    });
  }

  // Slot for demo shop
  await upsert(M.slots, 1, { shop_id: 34, start_time: '18:00', end_time: '20:00', comment: 'Evening slot', is_active: 1, is_deleted: 0 });

  // One sample event
  await upsert(M.events, 1, {
    title: 'Live Jazz Night',
    description: 'Live jazz every Friday',
    image: 'jazz.jpg',
    event_date: new Date(),
    event_time: '20:00',
    event_place: 'Liquidity Bar',
    contact_email: 'events@liquidity.com',
    contact_phone: '4165551234',
    is_active: 1,
    is_deleted: 0
  });

  console.log('✅ Seed complete. Demo login: demo@liquidity.com / demo123');
  await mongoose.disconnect();
}

run().catch(err => { console.error(err); process.exit(1); });
