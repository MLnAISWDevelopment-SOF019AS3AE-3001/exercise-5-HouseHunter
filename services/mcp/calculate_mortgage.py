"""Calculate indicative monthly mortgage payments."""

from __future__ import annotations

import math
from typing import Any

TOOL_DESCRIPTION = (
    "Calculate an indicative monthly annuity mortgage payment using the "
    "purchase price, down payment, annual interest rate, and loan term. "
    "Excludes fees, insurance, and other housing costs."
)

INPUT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "purchase_price_eur": {
            "type": "number",
            "exclusiveMinimum": 0,
            "description": "Property purchase price in euros.",
        },
        "down_payment_eur": {
            "type": "number",
            "minimum": 0,
            "description": "Down payment in euros.",
        },
        "annual_interest_rate_percent": {
            "type": "number",
            "minimum": 0,
            "maximum": 100,
            "description": "Annual nominal interest rate as a percentage, e.g. 4.5.",
        },
        "term_years": {
            "type": "integer",
            "minimum": 1,
            "maximum": 50,
            "description": "Mortgage repayment term in years.",
        },
    },
    "required": [
        "purchase_price_eur",
        "down_payment_eur",
        "annual_interest_rate_percent",
        "term_years",
    ],
    "additionalProperties": False,
}


def _number(inputs: dict[str, Any], name: str) -> float:
    value = inputs[name]
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a finite number.")
    number = float(value)
    if not math.isfinite(number):
        raise ValueError(f"{name} must be a finite number.")
    return number


def calculate_mortgage(inputs: dict[str, Any]) -> dict[str, Any]:
    """Return a standard fixed-rate annuity estimate for principal and interest."""
    required = set(INPUT_SCHEMA["required"])
    missing = required - inputs.keys()
    if missing:
        raise ValueError(f"Missing required fields: {', '.join(sorted(missing))}.")
    extra = inputs.keys() - required
    if extra:
        raise ValueError(f"Unexpected fields: {', '.join(sorted(extra))}.")

    purchase_price = _number(inputs, "purchase_price_eur")
    down_payment = _number(inputs, "down_payment_eur")
    annual_rate = _number(inputs, "annual_interest_rate_percent")
    term_years = inputs["term_years"]
    if isinstance(term_years, bool) or not isinstance(term_years, int):
        raise ValueError("term_years must be an integer.")
    if purchase_price <= 0:
        raise ValueError("purchase_price_eur must be greater than zero.")
    if not 0 <= down_payment <= purchase_price:
        raise ValueError("down_payment_eur must be between zero and the purchase price.")
    if not 0 <= annual_rate <= 100:
        raise ValueError("annual_interest_rate_percent must be between zero and 100.")
    if not 1 <= term_years <= 50:
        raise ValueError("term_years must be between 1 and 50.")

    principal = purchase_price - down_payment
    payment_count = term_years * 12
    monthly_rate = annual_rate / 100 / 12
    if principal == 0:
        monthly_payment = 0.0
    elif monthly_rate == 0:
        monthly_payment = principal / payment_count
    else:
        monthly_payment = principal * monthly_rate / (
            1 - (1 + monthly_rate) ** -payment_count
        )
    total_paid = monthly_payment * payment_count

    return {
        "loan_principal_eur": round(principal, 2),
        "monthly_payment_eur": round(monthly_payment, 2),
        "total_paid_eur": round(total_paid, 2),
        "total_interest_eur": round(total_paid - principal, 2),
        "repayment_type": "fixed-rate annuity estimate",
        "assumptions": [
            "The interest rate stays constant for the full term.",
            "Payment includes principal and interest only.",
            "Fees, insurance, taxes, and other housing costs are excluded.",
            "This calculation is illustrative, not personalized financial advice.",
        ],
    }
