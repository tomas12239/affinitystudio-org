export type ModelPageContent = {
  slug: string;
  name: string;
  media: "image" | "video";
  title: string;
  description: string;
  intro: string;
  what: { title: string; description: string; items: { title: string; description: string }[] };
  why: { title: string; description: string; items: { title: string; description: string }[] };
  how: { title: string; description: string; items: { title: string; description: string }[] };
  who: { title: string; description: string; items: { title: string; description: string }[] };
  faq: { question: string; answer: string }[];
};

export const modelPages = {
  "seedance-3-0": {
    slug: "seedance-3-0", name: "Seedance 3.0", media: "video",
    title: "Seedance 3.0 AI Video Generator | Create Video Online",
    description: "Explore Seedance 3.0 video ideas, from text-to-video scenes to image-to-video motion. Plan a shot, write a prompt, and create in AffinityStudio.",
    intro: "Turn a scene in your head into a clear video brief. Start with a text prompt or a reference image, then shape the subject, motion, and camera direction in one workspace.",
    what: { title: "What can you create with Seedance 3.0?", description: "Start with the format your story needs. Each idea below begins with a simple prompt and a clear visual goal.", items: [
      { title: "Text-to-video scenes", description: "Describe a subject, setting, action, and camera move for a short visual scene." },
      { title: "Image-to-video motion", description: "Use a still image as a visual starting point and describe how the scene should move." },
      { title: "Product videos", description: "Build a product shot around texture, lighting, background, and a single camera move." },
      { title: "Social video concepts", description: "Draft vertical hooks, reveal shots, and short clips for social posts." },
    ] },
    why: { title: "Why plan your video with Seedance 3.0?", description: "A useful video prompt tells the generator what should stay consistent and what should change over time.", items: [
      { title: "Clear subject", description: "Name the main person or object first so every shot has a focal point." },
      { title: "Readable motion", description: "Describe one main action and its direction before adding smaller details." },
      { title: "Intentional camera", description: "Choose a close-up, tracking shot, or wide view to support the scene." },
      { title: "Practical iteration", description: "Change one part of the prompt at a time when refining a video idea." },
    ] },
    how: { title: "How to make an AI video", description: "Move from an idea to a video prompt in three focused steps.", items: [
      { title: "Write the scene", description: "Describe the subject, location, mood, and action in plain language." },
      { title: "Add visual direction", description: "Set framing and camera movement; add a reference image when it helps." },
      { title: "Create and refine", description: "Open the video workspace, choose an available model, and refine your prompt after reviewing the result." },
    ] },
    who: { title: "Who uses Seedance 3.0 video ideas?", description: "Shape a video brief for the kind of work you need to deliver.", items: [
      { title: "Creators", description: "Outline short scenes and visual hooks for social channels." },
      { title: "Marketers", description: "Explore campaign concepts and product video directions." },
      { title: "Filmmakers", description: "Previsualize framing, movement, and scene transitions." },
      { title: "Design teams", description: "Communicate motion ideas before production begins." },
    ] },
    faq: [
      { question: "Can I start with a text prompt?", answer: "Yes. Describe the subject, action, setting, and camera movement in the video workspace." },
      { question: "Can I use an image as a starting point?", answer: "The video workspace includes image-to-video options when supported by the selected model." },
      { question: "How do I improve a video prompt?", answer: "Keep the main action clear, specify the camera movement, and revise one instruction at a time." },
    ],
  },
  "kling-4-0": {
    slug: "kling-4-0", name: "Kling 4.0", media: "video",
    title: "Kling 4.0 AI Video Generator | Create Video Online",
    description: "Explore Kling 4.0 video ideas for text-to-video, image-to-video, product clips, and cinematic scenes in AffinityStudio.",
    intro: "Build a video brief around movement. Describe the action, choose a camera angle, and use a reference image when the opening frame matters.",
    what: { title: "What can you create with Kling 4.0?", description: "Give every clip a purpose, from a quick product reveal to a cinematic scene.", items: [
      { title: "Cinematic shots", description: "Describe lighting, framing, and movement for a scene with a clear mood." },
      { title: "Image-to-video clips", description: "Begin with a reference frame and define the motion that follows." },
      { title: "Product reveals", description: "Show an object from a chosen angle with a simple camera move." },
      { title: "Short social clips", description: "Turn one visual hook into a focused vertical video concept." },
    ] },
    why: { title: "Why use a shot-first video workflow?", description: "Strong AI video starts with decisions a camera operator would understand.", items: [
      { title: "One main action", description: "Keep the movement easy to follow instead of stacking competing actions." },
      { title: "Defined framing", description: "Set the shot size before describing background detail." },
      { title: "Consistent subject", description: "Use a reference image when the subject's appearance matters." },
      { title: "Faster revisions", description: "Adjust motion, framing, or lighting separately to learn what works." },
    ] },
    how: { title: "How to create a Kling 4.0 video concept", description: "Write like a director: subject first, then motion, then camera.", items: [
      { title: "Choose your starting point", description: "Write a scene prompt or prepare an image for the first frame." },
      { title: "Direct the movement", description: "State what moves, where it moves, and how the camera follows." },
      { title: "Generate and review", description: "Use an available video model in the workspace, review the clip, and refine the shot." },
    ] },
    who: { title: "Who creates Kling 4.0 video concepts?", description: "Use a shot brief to communicate motion across different projects.", items: [
      { title: "Video creators", description: "Sketch visual hooks and B-roll for short videos." },
      { title: "Brands", description: "Develop product reveals and campaign storyboards." },
      { title: "Storytellers", description: "Test atmosphere, camera direction, and scene pacing." },
      { title: "Creative teams", description: "Share a specific moving-image direction with collaborators." },
    ] },
    faq: [
      { question: "What should a Kling 4.0 video prompt include?", answer: "Include the subject, action, setting, shot size, and camera movement." },
      { question: "Can I animate a still image?", answer: "Choose an image-to-video option in the workspace when the selected model supports it." },
      { question: "What makes a product reveal easier to control?", answer: "Use one object, one camera move, and a clear lighting direction in the prompt." },
    ],
  },
  "gpt-image-3": {
    slug: "gpt-image-3", name: "GPT Image 3", media: "image",
    title: "GPT Image 3 AI Image Generator | Create Images Online",
    description: "Explore GPT Image 3 image ideas for product visuals, posters, illustrations, and image editing. Create and refine in AffinityStudio.",
    intro: "Start with the image you need to make. Describe the subject, composition, style, and any words that must appear, then refine the result in the image workspace.",
    what: { title: "What can you create with GPT Image 3?", description: "Plan images for real creative tasks, from a first concept to a finished layout direction.", items: [
      { title: "Product visuals", description: "Place a product in a setting with clear lighting and composition." },
      { title: "Posters and graphics", description: "Define the headline, visual hierarchy, and space for supporting text." },
      { title: "Editorial illustrations", description: "Turn an article idea into a scene with a distinct subject and style." },
      { title: "Image edits", description: "Describe the exact part of an existing image you want to change." },
    ] },
    why: { title: "Why start with a precise image brief?", description: "The strongest prompt explains what the image is for as well as what it shows.", items: [
      { title: "Clear composition", description: "Place the subject and leave room for text or interface elements." },
      { title: "Useful details", description: "Specify materials, light, color, and background only where they matter." },
      { title: "Editable direction", description: "Keep the desired change specific when revising an existing image." },
      { title: "Repeatable workflow", description: "Save the working prompt and change one instruction at a time." },
    ] },
    how: { title: "How to create an AI image", description: "A short, concrete prompt usually gives you the best starting point.", items: [
      { title: "Describe the result", description: "Name the subject, purpose, setting, and visual style." },
      { title: "Set the layout", description: "Choose an aspect ratio and note any text or open space the design needs." },
      { title: "Create and refine", description: "Open the image workspace, select an available model, and adjust the prompt after reviewing the result." },
    ] },
    who: { title: "Who creates GPT Image 3 concepts?", description: "Make image directions for everyday design and communication work.", items: [
      { title: "Designers", description: "Explore layouts, art direction, and visual concepts." },
      { title: "Marketers", description: "Draft product graphics and campaign images." },
      { title: "Writers", description: "Illustrate articles and explain ideas visually." },
      { title: "Small businesses", description: "Plan images for listings, announcements, and social posts." },
    ] },
    faq: [
      { question: "Can I create an image from text?", answer: "Yes. Describe the image in the workspace and choose an available image model." },
      { question: "Can I edit an uploaded image?", answer: "Use an image editing option in the workspace when supported by the selected model." },
      { question: "How should I prompt for text in an image?", answer: "Quote the exact words and describe where they belong in the composition." },
    ],
  },
  "seedream-5-5": {
    slug: "seedream-5-5", name: "Seedream 5.5", media: "image",
    title: "Seedream 5.5 AI Image Generator | Create Images Online",
    description: "Explore Seedream 5.5 image ideas for portraits, product photography, illustrations, and visual concepts in AffinityStudio.",
    intro: "Give your image a clear visual direction. Combine a subject, setting, lighting, and style to build an image brief you can refine in the workspace.",
    what: { title: "What can you create with Seedream 5.5?", description: "Use a visual brief to turn a rough idea into a purposeful image concept.", items: [
      { title: "Portrait concepts", description: "Describe the subject, pose, setting, and light for a portrait direction." },
      { title: "Product photography", description: "Plan materials, surface, background, and camera angle for a product image." },
      { title: "Illustrations", description: "Set the story, palette, and art style for an editorial scene." },
      { title: "Campaign visuals", description: "Create a consistent direction for banners and social images." },
    ] },
    why: { title: "Why use a visual brief for Seedream 5.5?", description: "A clear brief makes it easier to judge whether an image serves its intended use.", items: [
      { title: "Purpose first", description: "Decide where the image will appear before choosing its format." },
      { title: "Focused style", description: "Use a few concrete references such as light, palette, and material." },
      { title: "Flexible framing", description: "Leave space for a title or crop when the image is part of a layout." },
      { title: "Controlled revisions", description: "Keep the strongest parts and describe only the change you need." },
    ] },
    how: { title: "How to build a Seedream 5.5 image concept", description: "Start broad, then add the details that make the image useful.", items: [
      { title: "Choose the subject", description: "Describe what should be in focus and why the image is needed." },
      { title: "Shape the look", description: "Add composition, lighting, color, style, and an aspect ratio." },
      { title: "Create and adjust", description: "Use an available image model in the workspace and refine your brief from the result." },
    ] },
    who: { title: "Who creates Seedream 5.5 image concepts?", description: "Build clear visual directions for projects of different sizes.", items: [
      { title: "Artists", description: "Explore mood, composition, and illustration ideas." },
      { title: "Ecommerce teams", description: "Plan product scenes and listing images." },
      { title: "Content creators", description: "Develop covers and social graphics." },
      { title: "Brand teams", description: "Explore a consistent visual language for campaigns." },
    ] },
    faq: [
      { question: "What should I put in a Seedream 5.5 image prompt?", answer: "Describe the subject, setting, composition, lighting, and intended use." },
      { question: "Can I use a reference image?", answer: "The workspace offers image reference options where the selected model supports them." },
      { question: "How do I get a consistent look?", answer: "Keep your palette, lighting, framing, and style instructions consistent across prompts." },
    ],
  },
} satisfies Record<string, ModelPageContent>;
