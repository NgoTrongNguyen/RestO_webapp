from fastapi import APIRouter, Depends

from ..auth.security import protect_browser_request
from ..auth.store import require_permission
from ..billing import store
from ..billing.schemas import BillView, InvoiceSummary, InvoiceView, OpenOrderView, PayInput

router = APIRouter(prefix="/billing", tags=["billing"], dependencies=[Depends(protect_browser_request)])
cashier = require_permission("billing:write")


@router.get("/orders", response_model=list[OpenOrderView])
def list_open_orders(_actor=Depends(cashier)):
    with store.billing_connection() as connection:
        return store.list_open_orders(connection)


@router.get("/orders/{order_id}", response_model=BillView)
def get_bill(order_id: int, _actor=Depends(cashier)):
    with store.billing_connection() as connection:
        return store.get_bill(connection, order_id)


@router.post("/orders/{order_id}/pay", response_model=InvoiceView, status_code=201)
def pay_order(order_id: int, payload: PayInput, actor=Depends(cashier)):
    with store.billing_connection() as connection:
        return store.pay_order(connection, order_id, payload.method, payload.received_amount, actor["id"])


@router.get("/invoices", response_model=list[InvoiceSummary])
def list_invoices(_actor=Depends(cashier)):
    with store.billing_connection() as connection:
        return store.list_invoices(connection)


@router.get("/invoices/{invoice_id}", response_model=InvoiceView)
def get_invoice(invoice_id: int, _actor=Depends(cashier)):
    with store.billing_connection() as connection:
        return store.get_invoice(connection, invoice_id)
