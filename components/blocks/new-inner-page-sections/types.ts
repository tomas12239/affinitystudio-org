export type NewInnerPageCardItem = {
  title: string;
  description: string;
  label?: string;
};

export type NewInnerPageSectionContent = {
  enabled: boolean;
  eyebrow?: string;
  title: string;
  description?: string;
  items: NewInnerPageCardItem[];
};

export type NewInnerPageFaqItem = {
  question: string;
  answer: string;
};

export type NewInnerPageFaqContent = {
  enabled: boolean;
  eyebrow?: string;
  title: string;
  description?: string;
  items: NewInnerPageFaqItem[];
};
