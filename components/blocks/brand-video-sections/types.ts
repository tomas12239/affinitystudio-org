export type BrandVideoCardItem = {
  label?: string;
  title: string;
  description: string;
};

export type BrandVideoSectionContent = {
  enabled: boolean;
  eyebrow?: string;
  title: string;
  description?: string;
  items: BrandVideoCardItem[];
};

export type BrandVideoFaqItem = {
  question: string;
  answer: string;
};

export type BrandVideoFaqContent = {
  enabled: boolean;
  eyebrow?: string;
  title: string;
  description?: string;
  items: BrandVideoFaqItem[];
};

export type BrandVideoCtaContent = {
  enabled: boolean;
  eyebrow?: string;
  title: string;
  description?: string;
  button_label: string;
};
