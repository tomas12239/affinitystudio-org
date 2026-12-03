type PaymentAvailabilityResponse = {
  code?: number;
  data?: {
    anyway?: boolean;
  };
};

export type PaymentAvailability = {
  anyway: boolean;
};

let availabilityRequest: Promise<PaymentAvailability> | undefined;

export function getPaymentAvailability() {
  if (!availabilityRequest) {
    availabilityRequest = fetch("/api/payment-options", {
      cache: "no-store",
    })
      .then(async (response) => {
        const payload = (await response.json()) as PaymentAvailabilityResponse;
        if (!response.ok || payload.code !== 0) {
          throw new Error("Payment availability could not be loaded");
        }
        return {
          anyway: payload.data?.anyway === true,
        };
      })
      .catch(() => ({ anyway: false }));
  }
  return availabilityRequest;
}

