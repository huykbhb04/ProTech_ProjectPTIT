// Keep in step with the checks in the server's authController and the website.
export const MIN_PASSWORD_LENGTH = 8;
export const isEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
export const isPhone = value => /^(0|84)(3|5|7|8|9)[0-9]{8}$/.test(String(value || '').trim());

export const registrationError = ({ fullName, email, phoneNumber, password, otp }) => {
    if (!String(fullName || '').trim()) return 'Nhập họ tên.';
    if (!isEmail(email)) return 'Email không hợp lệ.';
    if (!isPhone(phoneNumber)) return 'Số điện thoại không hợp lệ (VD: 0912345678).';
    if (String(password || '').length < MIN_PASSWORD_LENGTH) return `Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`;
    if (!String(otp || '').trim()) return 'Nhập mã xác thực đã gửi tới email.';
    return '';
};
