export type UpscaylGeneratorContent = {
  title: string;
  description: string;
};

export type UpscaylSectionItem = {
  title: string;
  description: string;
};

export type UpscaylSectionContent = {
  eyebrow?: string;
  title?: string;
  title_accent?: string;
  description?: string;
  item_label?: string;
  items: UpscaylSectionItem[];
};

export type UpscaylFaqItem = {
  question: string;
  answer: string;
};

export type UpscaylFaqContent = {
  eyebrow?: string;
  title?: string;
  title_accent?: string;
  description?: string;
  items: UpscaylFaqItem[];
};

export type UpscaylCtaContent = {
  eyebrow: string;
  title: string;
  description: string;
  button: string;
};

export type UpscaylComparisonItem = {
  title: string;
  category: string;
  scale: string;
  before_src: string;
  after_src: string;
  before_overlay_src?: string;
  before_alt: string;
  after_alt: string;
  source_resolution: string;
  output_resolution: string;
  source_file_size: string;
  output_file_size: string;
  detail: string;
};

export type UpscaylComparisonContent = {
  eyebrow?: string;
  title: string;
  description?: string;
  before_label: string;
  after_label: string;
  source_label: string;
  output_label: string;
  file_size_label: string;
  detail_label: string;
  items: UpscaylComparisonItem[];
};

export type UpscaylVisualStoryItem = {
  eyebrow: string;
  title: string;
  description: string;
  before_src: string;
  after_src: string;
  before_overlay_src?: string;
  before_alt: string;
  after_alt: string;
  facts: string[];
};

export type UpscaylVisualStoriesContent = {
  eyebrow?: string;
  title: string;
  description?: string;
  before_label: string;
  after_label: string;
  items: UpscaylVisualStoryItem[];
};

export type UpscaylUseCaseItem = {
  title: string;
  description: string;
  image_src: string;
  image_alt: string;
  tag: string;
};

export type UpscaylUseCasesContent = {
  eyebrow?: string;
  title: string;
  description?: string;
  items: UpscaylUseCaseItem[];
};
