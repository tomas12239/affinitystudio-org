export type DolaAIVideoGeneratorContent = {
  title: string;
  description: string;
};

export type DolaAIVideoSectionItem = {
  title: string;
  description: string;
};

export type DolaAIVideoSectionContent = {
  eyebrow?: string;
  title?: string;
  title_accent?: string;
  description?: string;
  item_label?: string;
  items: DolaAIVideoSectionItem[];
};

export type DolaAIVideoFaqItem = {
  question: string;
  answer: string;
};

export type DolaAIVideoFaqContent = {
  eyebrow?: string;
  title?: string;
  title_accent?: string;
  description?: string;
  items: DolaAIVideoFaqItem[];
};

export type DolaAIVideoCtaContent = {
  eyebrow: string;
  title: string;
  description: string;
  button: string;
};
