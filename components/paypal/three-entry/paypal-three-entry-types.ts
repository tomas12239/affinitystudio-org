import type { PayPalButtonsComponentProps } from "@paypal/react-paypal-js";

export type PayPalCheckoutMode = "order" | "subscription";

export interface PayPalHostedSession {
  approvalUrl: string;
  orderId?: string;
  orderNo?: string;
}

export interface PayPalThreeEntryCopy {
  loading: string;
  redirecting: string;
  popupBlocked: string;
  walletButton: string;
  cardButton: string;
  cardTitle: string;
  cardDescription: string;
  cardNumber: string;
  cardNumberPlaceholder: string;
  expiry: string;
  expiryPlaceholder: string;
  securityCode: string;
  securityCodePlaceholder: string;
  cardholderName: string;
  cardholderPlaceholder: string;
  cardInvalid: string;
  cardLoading: string;
  processingCard: string;
  payByCard: string;
  cardUnavailable: string;
  poweredBy: string;
  sdkError: string;
  loginRequired: string;
}

export function createPayPalThreeEntryCopy(t: (key: string) => string): PayPalThreeEntryCopy {
  return {
    loading: t("loading"),
    redirecting: t("redirecting"),
    popupBlocked: t("popup_blocked"),
    walletButton: t("wallet_button"),
    cardButton: t("card_button"),
    cardTitle: t("card_title"),
    cardDescription: t("card_description"),
    cardNumber: t("card_number"),
    cardNumberPlaceholder: t("card_number_placeholder"),
    expiry: t("expiry"),
    expiryPlaceholder: t("expiry_placeholder"),
    securityCode: t("security_code"),
    securityCodePlaceholder: t("security_code_placeholder"),
    cardholderName: t("cardholder_name"),
    cardholderPlaceholder: t("cardholder_placeholder"),
    cardInvalid: t("card_invalid"),
    cardLoading: t("card_loading"),
    processingCard: t("processing_card"),
    payByCard: t("pay_by_card"),
    cardUnavailable: t("card_unavailable"),
    poweredBy: t("powered_by"),
    sdkError: t("sdk_error"),
    loginRequired: t("login_required"),
  };
}

export interface PayPalSdkCallbacks {
  createOrder?: PayPalButtonsComponentProps["createOrder"];
  createSubscription?: PayPalButtonsComponentProps["createSubscription"];
  onApprove: NonNullable<PayPalButtonsComponentProps["onApprove"]>;
  onCancel?: PayPalButtonsComponentProps["onCancel"];
  onError?: PayPalButtonsComponentProps["onError"];
}
