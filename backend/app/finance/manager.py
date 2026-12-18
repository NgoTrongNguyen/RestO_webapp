"""Temporary staff models for finance reports."""

from .placeholders import Invoice
from .schemas import FinancialReport, ReportFilters


class Employee:
    """Placeholder for the staff module."""


class Manager(Employee):
    def view_report(self, filters: ReportFilters, invoices: list[Invoice]) -> FinancialReport:
        return filters.create_report(invoices)
