export type CopyItem = {
  title: string;
  description: string;
};

export type AiPhotoEditorContent = {
  schema: {
    offer_description: string;
  };
  howToSchema: {
    name: string;
    supplies: string[];
    steps: Array<{ name: string; text: string }>;
  };
  gallery: {
    eyebrow: string;
    title: string;
    description: string;
    cta: string;
    imageAlts: Record<string, string>;
    disclosure?: string;
  };
  editor: {
    workspace_title: string;
    workspace_description: string;
    preview_badge: string;
    eyebrow: string;
    title: string;
    description: string;
    free_note: string;
    benefit_items: string[];
    upload_kicker: string;
    upload_title: string;
    upload_description: string;
    upload_button: string;
    prompt_kicker: string;
    prompt_label: string;
    prompt_placeholder: string;
    prompt_examples_label: string;
    prompt_examples: string[];
    edit_button: string;
    reset_button: string;
    result_title: string;
    result_placeholder: string;
    frontend_notice: string;
    image_alt: string;
    file_error: string;
    file_size_error: string;
    batch_size_error: string;
    file_count_error: string;
    reference_count: string;
    output_count_label: string;
    output_count_hint: string;
    sign_in_required: string;
    insufficient_credits: string;
    daily_limit_exceeded: string;
    uploading: string;
    generating: string;
    processing: string;
    generation_failed: string;
    generation_failed_refunded: string;
    download_button: string;
    result_alt: string;
  };
  sections: {
    capabilities: {
      eyebrow: string;
      title: string;
      description: string;
      items: CopyItem[];
    };
    examples: {
      eyebrow: string;
      title: string;
      description: string;
      before_label: string;
      after_label: string;
      comparison_label: string;
      prompt_label: string;
      cta: string;
      items: Array<
        CopyItem & {
          label: string;
          before_image: string;
          before_image_alt: string;
          after_image: string;
          after_image_alt: string;
          prompt: string;
        }
      >;
    };
    how_to: {
      eyebrow: string;
      title: string;
      description: string;
      step_label: string;
      items: CopyItem[];
    };
    why: {
      eyebrow: string;
      title: string;
      description: string;
      manual_label: string;
      manual_items: string[];
      ai_label: string;
      ai_items: string[];
    };
    use_cases: {
      eyebrow: string;
      title: string;
      description: string;
      items: Array<CopyItem & { label: string }>;
    };
    comments: {
      eyebrow: string;
      title: string;
      description: string;
      disclosure: string;
      item_label: string;
      items: Array<{
        name: string;
        role: string;
        avatar: string;
        avatar_alt: string;
        quote: string;
      }>;
    };
    related: {
      eyebrow: string;
      title: string;
      description: string;
      items: Array<CopyItem & { href: string; cta: string }>;
    };
  };
  faq: {
    eyebrow: string;
    title: string;
    description: string;
    expand_label: string;
    cta_eyebrow: string;
    cta_title: string;
    cta_description: string;
    cta_button: string;
    questions: Array<{ question: string; answer: string }>;
  };
};
