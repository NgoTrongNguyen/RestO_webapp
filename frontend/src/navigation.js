import {
  LayoutDashboard, Utensils, ClipboardList, ReceiptText, Boxes, UsersRound,
  ChartNoAxesCombined, ShieldCheck,
} from 'lucide-react';

export const navigation = [
  { slug: 'overview', path: '/', label: 'Tổng quan', icon: LayoutDashboard },
  { slug: 'orders', path: '/modules/orders', label: 'Đơn hàng & bàn ăn', description: 'Theo dõi bàn, ghi món và điều phối bếp.', icon: ClipboardList, permission: 'orders:write' },
  { slug: 'menu', path: '/modules/menu', label: 'Thực đơn', description: 'Quản lý danh mục, món ăn và giá bán.', icon: Utensils, permission: 'menu:read' },
  { slug: 'billing', path: '/modules/billing', label: 'Thanh toán', description: 'Thu tiền, xem và in hóa đơn.', icon: ReceiptText, permission: 'billing:write' },
  { slug: 'inventory', path: '/modules/inventory', label: 'Kho nguyên liệu', description: 'Theo dõi nhập kho, tồn kho và nhà cung cấp.', icon: Boxes, permission: 'inventory:write', roles: ['admin', 'manager'] },
  { slug: 'staff', path: '/modules/staff', label: 'Nhân viên & ca làm', description: 'Xem và phân công lịch làm việc.', icon: UsersRound, permission: 'staff:read' },
  { slug: 'finance', path: '/modules/finance', label: 'Báo cáo tài chính', description: 'Theo dõi doanh thu và xuất báo cáo.', icon: ChartNoAxesCombined, permission: 'finance:read' },
  { slug: 'accounts', path: '/modules/accounts', label: 'Tài khoản & phân quyền', description: 'Quản lý tài khoản và bảo mật phiên.', icon: ShieldCheck },
];

export function canAccess(account, item) {
  return !item.permission || account.permissions.includes(item.permission)
    || item.roles?.some((role) => account.roles.includes(role));
}

export function dateInVietnam() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}

export const vietnamDateLabel = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh',
});
