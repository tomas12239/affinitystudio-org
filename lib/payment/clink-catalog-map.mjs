const catalogMap = {
  version: 1,
  products: {
    starter_plan: {
      productId: "prd_fz745mcal04y",
      prices: {
        starter_monthly: { priceId: "price_fz745mcpkboi", type: "recurring", amount: 29.9, currency: "USD" },
        starter_yearly: { priceId: "price_fz745mekzl9o", type: "recurring", amount: 286.8, currency: "USD" },
      },
    },
    professional_plan: {
      productId: "prd_fz745ne3jngb",
      prices: {
        pro_monthly: { priceId: "price_fz745neg17v6", type: "recurring", amount: 79.9, currency: "USD" },
        pro_yearly: { priceId: "price_fz745ngdybel", type: "recurring", amount: 670.8, currency: "USD" },
      },
    },
    business_plan: {
      productId: "prd_fz745o6odty7",
      prices: {
        business_monthly: { priceId: "price_fz745o75v6rj", type: "recurring", amount: 199.9, currency: "USD" },
        business_yearly: { priceId: "price_fz745o91afi6", type: "recurring", amount: 1438.8, currency: "USD" },
      },
    },
    starter_pack: {
      productId: "prd_fz745pczo19z",
      prices: {
        starter_pack: { priceId: "price_fz745pdc5gqi", type: "one_time", amount: 49.9, currency: "USD" },
      },
    },
    growth_pack: {
      productId: "prd_fz745pzlqy0l",
      prices: {
        growth_pack: { priceId: "price_fz745q00qbn4", type: "one_time", amount: 99.9, currency: "USD" },
      },
    },
    professional_pack: {
      productId: "prd_fz745qnj9wp5",
      prices: {
        professional_pack: { priceId: "price_fz745qnvrdlq", type: "one_time", amount: 199.9, currency: "USD" },
      },
    },
    business_pack: {
      productId: "prd_fz745ra0cvkl",
      prices: {
        business_pack: { priceId: "price_fz745racue7t", type: "one_time", amount: 399.9, currency: "USD" },
      },
    },
  },
};

export default catalogMap;
