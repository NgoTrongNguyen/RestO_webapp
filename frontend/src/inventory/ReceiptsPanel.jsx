import { useState } from 'react';
import { formatDate, formatMoney, formatTime, receiptsApi } from './api.js';
import ReceiptDetailDialog from './ReceiptDetailDialog.jsx';
import { ListState, useList } from './shared.jsx';

/** Danh sách mọi phiếu nhập, kể cả phiếu đã hủy, để tra cứu lại. */
export default function ReceiptsPanel() {
  const receipts = useList(receiptsApi.list, 'receipts');
  const [openReceiptId, setOpenReceiptId] = useState(null);

  return (
    <section className="panel" aria-labelledby="receipts-heading">
      <h2 id="receipts-heading">Phiếu nhập</h2>
      <p className="inv-muted">Phiếu nhập không bị xóa. Phiếu đã hủy vẫn được giữ lại để tra cứu.</p>
      <ListState list={receipts} empty="Chưa có phiếu nhập nào.">
        {(items) => (
          <div className="inv-table-wrap">
            <table className="inv-table">
              <thead>
                <tr>
                  <th>Mã phiếu</th>
                  <th>Ngày</th>
                  <th>Giờ</th>
                  <th>Nhà cung cấp</th>
                  <th className="inv-number">Số dòng</th>
                  <th className="inv-number">Tổng tiền</th>
                  <th>Trạng thái</th>
                  <th><span className="visually-hidden">Thao tác</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map((receipt) => (
                  <tr key={receipt.id} className={receipt.status === 'cancelled' ? 'inv-row--inactive' : ''}>
                    <td className="inv-code">{receipt.code}</td>
                    <td>{formatDate(receipt.received_at)}</td>
                    <td>{formatTime(receipt.received_at)}</td>
                    <td>{receipt.supplier_name}</td>
                    <td className="inv-number">{receipt.line_count}</td>
                    <td className="inv-number">{formatMoney(receipt.total_amount)}</td>
                    <td>
                      <span className={`status ${receipt.status === 'active' ? 'status--ok' : 'status--unavailable'}`}>
                        {receipt.status === 'active' ? 'Đang hiệu lực' : 'Đã hủy'}
                      </span>
                    </td>
                    <td>
                      <div className="inv-actions">
                        <button type="button" onClick={() => setOpenReceiptId(receipt.id)}>Xem</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ListState>

      {openReceiptId !== null && (
        <ReceiptDetailDialog
          receiptId={openReceiptId}
          onClose={() => setOpenReceiptId(null)}
          onChanged={receipts.reload}
        />
      )}
    </section>
  );
}
