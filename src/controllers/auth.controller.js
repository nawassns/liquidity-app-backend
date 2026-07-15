// Auth & Profile — mirrors PHP Api.php:
//   userRegistration, verifyUser, userLogin, loginWithOtp, otpVerification,
//   forgetPassword, updateProfile, updateMyProfile, updatePassword, delete_account
const M = require('../models');
const { md5, ymdGis, ok, fail, nextSqlId, toPhpRow } = require('../utils/helpers');
const { signUser } = require('../middleware/auth.middleware');

// POST /api/userRegistration
exports.userRegistration = async (req, res) => {
  try {
    const data = { ...req.body };
    if (!data.email || !data.password) return fail(res, 'email and password are required');

    data.password = md5(data.password);
    data.is_active = 1;
    data.is_verified = 0;
    data.otp = 123456;
    data.created_at = new Date();

    data.sqlId = await nextSqlId('users', M.users);
    const created = await M.users.create(data);

    return ok(res, 'You have been registered successfully. Please verify your account to continue', {
      id: created.sqlId,
      user_type: '1'
    });
  } catch (err) {
    return fail(res, 'Failed to register. Please try again', { error: err.message });
  }
};

// POST /api/verifyUser
exports.verifyUser = async (req, res) => {
  try {
    const { id, otp } = req.body;
    const user = await M.users.findOne({ sqlId: Number(id), otp: Number(otp) });
    if (!user) return fail(res, 'You have entered a wrong OTP. Please enter the correct one to continue.');
    user.is_verified = 1;
    await user.save();
    return ok(res, 'Your mobile no has been verified successfully');
  } catch (err) {
    return fail(res, 'Verification failed', { error: err.message });
  }
};

// POST /api/userLogin
exports.userLogin = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return fail(res, 'email and password required');

    const user = await M.users.findOne({
      email: email,
      password: md5(password),
      is_active: 1,
      is_verified: 1
    });
    if (!user) return fail(res, 'Invalid login credentials! Please enter correct credentials or check whether your account is verified or not');

    return ok(res, 'You have successfully logged in', {
      user: toPhpRow(user),
      token: signUser(user)
    });
  } catch (err) {
    return fail(res, 'Login failed', { error: err.message });
  }
};

// POST /api/loginWithOtp  -> create user (if not exists) on a mobile-only flow,
// store OTP, return user & otp. PHP API gives back the user's id + an otp '123456'.
exports.loginWithOtp = async (req, res) => {
  try {
    const { mobile, email } = req.body;
    if (!mobile && !email) return fail(res, 'mobile or email required');

    const filter = mobile ? { mobile: String(mobile) } : { email: String(email) };
    let user = await M.users.findOne(filter);
    if (!user) {
      const sqlId = await nextSqlId('users', M.users);
      user = await M.users.create({
        sqlId,
        name: req.body.name || '',
        email: email || '',
        mobile: mobile || '',
        otp: 123456,
        is_active: 1,
        is_verified: 0,
        created_at: new Date()
      });
    } else {
      user.otp = 123456;
      await user.save();
    }
    return ok(res, 'OTP has been sent to your registered mobile number', {
      user: toPhpRow(user),
      otp: '123456'
    });
  } catch (err) {
    return fail(res, 'OTP login failed', { error: err.message });
  }
};

// POST /api/otpVerification
exports.otpVerification = async (req, res) => {
  try {
    const otp = Number(req.body.otp);
    const id = Number(req.body.id || 0);
    const mobile = String(req.body.mobile || '').trim();

    if (!otp || (!id && !mobile)) {
      return fail(res, 'mobile (or id) and otp are required');
    }

    const filter = {
      otp,
      is_active: 1,
      is_verified: 0,
      ...(id ? { sqlId: id } : { mobile })
    };

    const user = await M.users.findOne(filter);
    if (!user) {
      return fail(res, 'You have entered a wrong OTP. Please enter the correct one to continue');
    }

    user.is_verified = 1;
    await user.save();

    return ok(res, 'You have successfully logged in', {
      user: toPhpRow(user),
      token: signUser(user)
    });
  } catch (err) {
    return fail(res, 'OTP verification failed', { error: err.message });
  }
};

// POST /api/forgetPassword
exports.forgetPassword = async (req, res) => {
  try {
    const { email } = req.body;
    const user = await M.users.findOne({ email });
    if (!user) return fail(res, 'No account found with this email');
    user.otp = 123456;
    await user.save();
    return ok(res, 'Password reset OTP sent to your registered email', { id: user.sqlId });
  } catch (err) {
    return fail(res, 'Failed to process request', { error: err.message });
  }
};

// POST /api/updateProfile  (PHP: also gives ₹15 bonus + handles referrer_code)
exports.updateProfile = async (req, res) => {
  try {
    const data = { ...req.body };
    if (!data.id) return fail(res, 'id is required');

    const user = await M.users.findOne({ sqlId: Number(data.id) });
    if (!user) return fail(res, 'User not found');

    const inputReferrerCode = String(data.referrer_code || '').trim();
    data.is_active = 1;
    data.referral_code = 'LIQ' + Math.floor(100000 + Math.random() * 900000);
    data.created_at = new Date();

    if (inputReferrerCode) {
      const referrer = await M.users.findOne({
        referral_code: inputReferrerCode,
        is_deleted: { $ne: 1 }
      });

      if (referrer) {
        data.referrer_code = inputReferrerCode;
        data.referred_by = referrer.sqlId;

        const wId = await nextSqlId('wallets', M.wallets);
        await M.wallets.create({
          sqlId: wId,
          user_id: referrer.sqlId,
          type: 1,
          credit_type: 2,
          date_time: new Date(),
          amount: 15,
          status: 1,
          transaction_id: String(Date.now()),
          is_active: 1,
          is_deleted: 0
        });
      } else {
        data.referrer_code = '';
        data.referred_by = 0;
      }
    } else {
      data.referred_by = 0;
    }

    delete data.id;
    Object.assign(user, data);
    await user.save();

    const w2 = await nextSqlId('wallets', M.wallets);
    await M.wallets.create({
      sqlId: w2,
      user_id: user.sqlId,
      type: 1,
      credit_type: 2,
      date_time: new Date(),
      amount: 15,
      status: 1,
      transaction_id: String(Date.now() + 1),
      is_active: 1,
      is_deleted: 0
    });

    return ok(res, 'Your profile updated successfully', { user: toPhpRow(user) });
  } catch (err) {
    return fail(res, 'Failed to update', { error: err.message });
  }
};

// POST /api/updateMyProfile
exports.updateMyProfile = async (req, res) => {
  try {
    const data = { ...req.body };
    if (!data.id) return fail(res, 'id is required');
    const user = await M.users.findOne({ sqlId: Number(data.id) });
    if (!user) return fail(res, 'User not found');
    data.is_active = 1;
    delete data.id;
    Object.assign(user, data);
    await user.save();
    return ok(res, 'Your profile updated successfully', { user: toPhpRow(user) });
  } catch (err) {
    return fail(res, 'Failed to update', { error: err.message });
  }
};

// POST /api/updatePassword
exports.updatePassword = async (req, res) => {
  try {
    const { id, password, new_password } = req.body;
    const user = await M.users.findOne({ sqlId: Number(id), password: md5(password) });
    if (!user) return fail(res, 'Your old password does not match. Please try again');
    user.password = md5(new_password);
    await user.save();
    return ok(res, 'Your password updated successfully');
  } catch (err) {
    return fail(res, 'Failed to update', { error: err.message });
  }
};

// GET /api/delete_account/:id
exports.deleteAccount = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const user = await M.users.findOne({ sqlId: id });
    if (!user) return fail(res, 'User not found');
    user.is_deleted = 1;
    user.is_active = 0;
    await user.save();
    return ok(res, 'Account deleted successfully');
  } catch (err) {
    return fail(res, 'Failed to delete account', { error: err.message });
  }
};
// silence unused var
void ymdGis;
