"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Check,
  ChevronDown,
  ImagePlus,
  LayoutTemplate,
  Palette,
  Search,
  Sparkles,
} from "lucide-react";
import { useMemo, useState } from "react";
import { trackAnalyticsEvent } from "@/lib/analytics";

export type ImageStyleId =
  | "auto"
  | "design"
  | "game-art-2d"
  | "animation-3d"
  | "photography"
  | "abstract"
  | "cinematic"
  | "aerial-photography"
  | "realistic"
  | "african-bead-art"
  | "anime"
  | "art-nouveau"
  | "comic"
  | "spray-paint"
  | "cyberpunk"
  | "album-cover"
  | "vintage-tattoo"
  | "pixel-art";

const IMAGE_STYLE_PROMPT_TEXT: Record<ImageStyleId, string> = {
  auto: "",
  design:
    "contemporary graphic design, clean geometry, disciplined layout and bold visual hierarchy",
  "game-art-2d":
    "polished 2D game art, colorful illustrated world, readable silhouettes and layered environment detail",
  "animation-3d":
    "premium 3D animated-film style, expressive character design, dimensional materials and soft cinematic lighting",
  photography:
    "photorealistic professional photography, natural light, realistic materials and fine detail",
  abstract:
    "abstract visual art, bold geometry, expressive texture, layered forms and confident color relationships",
  cinematic:
    "cinematic visual style, dramatic lighting, filmic color grading and atmospheric depth",
  "aerial-photography":
    "aerial photography, dramatic top-down viewpoint, clear landscape geometry and realistic environmental detail",
  realistic:
    "highly realistic visual treatment, natural proportions, lifelike surface detail and believable lighting",
  "african-bead-art":
    "intricate African bead artwork, richly patterned bead mosaic, tactile handmade detail and vibrant color",
  anime:
    "high-quality anime style, expressive design, clean linework and polished cel shading",
  "art-nouveau":
    "Art Nouveau illustration, elegant flowing curves, ornamental botanicals and refined decorative framing",
  comic:
    "graphic comic-book style, dynamic framing, confident ink lines and bold controlled color",
  "spray-paint":
    "expressive spray-paint art, urban wall texture, visible overspray, energetic marks and vivid color",
  cyberpunk:
    "cyberpunk aesthetic, neon city light, futuristic technology, deep contrast and atmospheric haze",
  "album-cover":
    "iconic album-cover art direction, singular visual metaphor, balanced square composition and distinctive music identity",
  "vintage-tattoo":
    "vintage tattoo flash style, bold traditional outlines, aged paper texture and restrained classic color",
  "pixel-art":
    "crisp pixel art, limited retro palette, deliberate pixel clusters and clean hard edges",
};

export function getImageStylePromptText(style: ImageStyleId) {
  const description = IMAGE_STYLE_PROMPT_TEXT[style];
  return description ? `Visual style: ${description}.` : "";
}

type TemplateCategory =
  | "All"
  | "Product"
  | "Ads"
  | "Social"
  | "Portrait"
  | "Edit"
  | "Infographic"
  | "Brand"
  | "UI";

type ImageTemplate = {
  id: string;
  category: Exclude<TemplateCategory, "All">;
  title: string;
  description: string;
  image: string;
  prompt: string;
  fallbackSubject: string;
  aspectRatio: string;
  reference: "none" | "recommended" | "required";
};

export type AppliedImageTemplate = {
  id: string;
  title: string;
  prompt: string;
  aspectRatio: string;
  referenceRequired: boolean;
};

const TEMPLATE_CATEGORIES: TemplateCategory[] = [
  "All",
  "Product",
  "Ads",
  "Social",
  "Portrait",
  "Edit",
  "Infographic",
  "Brand",
  "UI",
];

const getTemplatePreviewPath = (templateId: string) =>
  `/imgs/template-previews/${templateId}.webp`;

const IMAGE_TEMPLATES: ImageTemplate[] = [
  {
    id: "product-studio",
    category: "Product",
    title: "Product Studio",
    description: "Clean commercial product photography",
    image: "/imgs/studio-editorial/01-minimal-product.jpg",
    prompt:
      "Create a polished studio product image of {subject}. Center the product on a clean neutral set with soft directional lighting, realistic materials, controlled shadows, crisp edges, and premium commercial photography suitable for an ecommerce product page.",
    fallbackSubject: "a premium consumer product",
    aspectRatio: "1:1",
    reference: "recommended",
  },
  {
    id: "product-lifestyle",
    category: "Product",
    title: "Lifestyle Product",
    description: "Natural product-in-use campaign scene",
    image: "/imgs/studio-editorial/04-fujifilm-lifestyle.jpg",
    prompt:
      "Create a lifestyle campaign image featuring {subject}. Place it naturally in an aspirational everyday setting with warm daylight, believable human-scale details, premium art direction, and clear visual focus on the product.",
    fallbackSubject: "a modern lifestyle product",
    aspectRatio: "4:5",
    reference: "recommended",
  },
  {
    id: "exploded-product",
    category: "Product",
    title: "Exploded Product View",
    description: "Show components and construction clearly",
    image: "/imgs/studio-samples/06-exploded-product.jpg",
    prompt:
      "Create a precise exploded-view product visualization of {subject}. Separate the major components in logical assembly order, preserve realistic proportions and materials, use a clean studio background, subtle technical labels, and premium industrial-design presentation.",
    fallbackSubject: "a sophisticated consumer device",
    aspectRatio: "4:3",
    reference: "recommended",
  },
  {
    id: "product-poster",
    category: "Ads",
    title: "Product Poster",
    description: "Bold launch poster with room for copy",
    image: "/imgs/studio-editorial/03-camera-lens-poster.jpg",
    prompt:
      "Design a bold advertising poster for {subject}. Use a strong hero composition, dramatic lighting, a distinctive campaign background, clear visual hierarchy, intentional negative space for a headline and CTA, and polished agency-level art direction.",
    fallbackSubject: "a newly launched product",
    aspectRatio: "4:5",
    reference: "recommended",
  },
  {
    id: "campaign-visual",
    category: "Ads",
    title: "Campaign Visual",
    description: "Premium horizontal brand campaign",
    image: "/imgs/studio-samples/01-watch-campaign.jpg",
    prompt:
      "Create a premium horizontal campaign visual for {subject}. Build one memorable visual idea around the product, with cinematic lighting, confident composition, brand-safe colors, refined retouching, and generous space for campaign messaging.",
    fallbackSubject: "a premium brand launch",
    aspectRatio: "16:9",
    reference: "recommended",
  },
  {
    id: "creative-ad",
    category: "Ads",
    title: "Creative Social Ad",
    description: "High-impact visual made to stop the scroll",
    image: "/imgs/studio-editorial/06-action-product.jpg",
    prompt:
      "Create a high-impact social advertisement for {subject}. Use an energetic focal moment, bold color contrast, concise composition, realistic motion cues, polished commercial lighting, and clear space for a short benefit-led headline.",
    fallbackSubject: "an exciting consumer product",
    aspectRatio: "1:1",
    reference: "recommended",
  },
  {
    id: "youtube-thumbnail",
    category: "Social",
    title: "YouTube Thumbnail",
    description: "Readable, expressive, high-click composition",
    image: "/imgs/studio-editorial/10-fisheye-poster.jpg",
    prompt:
      "Create a high-click YouTube thumbnail about {subject}. Use one dominant subject, an expressive visual hook, strong foreground-background separation, bold contrast, a clean area for 3 to 5 words of large text, and a composition that remains readable at small size.",
    fallbackSubject: "a surprising creative story",
    aspectRatio: "16:9",
    reference: "none",
  },
  {
    id: "instagram-post",
    category: "Social",
    title: "Instagram Post",
    description: "Polished square post with a strong hook",
    image: "/imgs/studio-samples/12-retro-summer.jpg",
    prompt:
      "Create a polished square Instagram post about {subject}. Use an immediate visual hook, stylish color harmony, a clear focal subject, editorial-quality composition, and enough breathing room for a short social caption or graphic accent.",
    fallbackSubject: "a joyful seasonal moment",
    aspectRatio: "1:1",
    reference: "none",
  },
  {
    id: "album-cover",
    category: "Social",
    title: "Album Cover",
    description: "Distinctive cover art with visual identity",
    image: "/imgs/studio-editorial/09-music-collage.jpg",
    prompt:
      "Create distinctive album cover artwork for {subject}. Develop a singular visual metaphor, confident art direction, rich texture, balanced square composition, and intentional space for the artist name and title without rendering illegible text.",
    fallbackSubject: "an atmospheric contemporary music release",
    aspectRatio: "1:1",
    reference: "none",
  },
  {
    id: "professional-headshot",
    category: "Portrait",
    title: "Professional Headshot",
    description: "Confident, natural profile portrait",
    image: "/imgs/studio-editorial/12-fresnel-portrait.jpg",
    prompt:
      "Create a professional headshot of {subject}. Preserve a natural, approachable expression with flattering studio light, realistic skin texture, clean wardrobe styling, subtle depth of field, and a refined neutral background suitable for a professional profile.",
    fallbackSubject: "a confident creative professional",
    aspectRatio: "4:5",
    reference: "recommended",
  },
  {
    id: "fashion-editorial",
    category: "Portrait",
    title: "Fashion Editorial",
    description: "Magazine-quality portrait art direction",
    image: "/imgs/studio-editorial/11-artist-editorial.jpg",
    prompt:
      "Create a fashion editorial portrait of {subject}. Use expressive styling, sophisticated directional light, premium magazine art direction, intentional posing, tactile fabric detail, and a visually distinctive but uncluttered environment.",
    fallbackSubject: "a contemporary fashion model",
    aspectRatio: "4:5",
    reference: "recommended",
  },
  {
    id: "character-portrait",
    category: "Portrait",
    title: "Character Portrait",
    description: "Cinematic identity and storytelling",
    image: "/imgs/studio-editorial/16-red-studio-portrait.jpg",
    prompt:
      "Create a cinematic character portrait of {subject}. Communicate personality through expression, wardrobe and lighting, use strong color storytelling, realistic facial detail, shallow depth of field, and a memorable hero-frame composition.",
    fallbackSubject: "an intriguing original character",
    aspectRatio: "4:5",
    reference: "recommended",
  },
  {
    id: "replace-background",
    category: "Edit",
    title: "Replace Background",
    description: "Keep the subject, rebuild the setting",
    image: "/imgs/background-remover-v2/product-after.webp",
    prompt:
      "Keep the main subject from the reference image unchanged and replace only the background with {subject}. Match perspective, contact shadows, reflections, color temperature and depth of field so the composite looks naturally photographed.",
    fallbackSubject: "a clean premium studio environment",
    aspectRatio: "auto",
    reference: "required",
  },
  {
    id: "room-redesign",
    category: "Edit",
    title: "Room Redesign",
    description: "Restyle a room while preserving its structure",
    image: "/imgs/showcases/5.webp",
    prompt:
      "Redesign the room in the reference image as {subject}. Preserve the room geometry, windows, doors and camera angle while updating the furniture, materials, lighting and decor with realistic scale and coherent interior-design styling.",
    fallbackSubject: "a warm modern minimalist interior",
    aspectRatio: "16:9",
    reference: "required",
  },
  {
    id: "restore-photo",
    category: "Edit",
    title: "Restore Old Photo",
    description: "Repair damage without changing identity",
    image: "/images/affinity-studio/ba/enh-portrait-after.webp",
    prompt:
      "Restore the reference photograph while preserving the people, identity, pose and original historical character. Remove scratches, dust, folds and fading; recover natural contrast and fine detail; keep skin and textures realistic without plastic smoothing or invented features. {subject}",
    fallbackSubject: "Use restrained, authentic colorization only when appropriate.",
    aspectRatio: "auto",
    reference: "required",
  },
  {
    id: "technical-infographic",
    category: "Infographic",
    title: "Technical Infographic",
    description: "Explain a system with clear visual hierarchy",
    image: "/imgs/studio-editorial/08-technical-infographic.jpg",
    prompt:
      "Create a clean technical infographic explaining {subject}. Organize the information into a clear hierarchy with one title area, 3 to 5 visual sections, precise diagrams, simple icons, restrained colors, strong alignment, and generous whitespace. Avoid dense paragraphs and illegible micro-text.",
    fallbackSubject: "how a modern product works",
    aspectRatio: "4:3",
    reference: "none",
  },
  {
    id: "product-explainer",
    category: "Infographic",
    title: "Product Explainer",
    description: "Benefits, features and components at a glance",
    image: "/imgs/studio-samples/06-exploded-product.jpg",
    prompt:
      "Create a product explainer graphic for {subject}. Show one hero product view plus concise feature callouts, material or component details, a logical reading path, polished commercial rendering, consistent iconography, and clear space for short labels.",
    fallbackSubject: "an innovative consumer product",
    aspectRatio: "16:9",
    reference: "recommended",
  },
  {
    id: "data-story",
    category: "Infographic",
    title: "Data Story",
    description: "Turn a key insight into an editorial graphic",
    image: "/imgs/studio-samples/02-seafood-flat-lay.jpg",
    prompt:
      "Create an editorial data-story graphic about {subject}. Lead with one clear insight, use 2 to 4 simple charts or visual comparisons, consistent scales, accessible color contrast, concise labels, and a polished layout that can be understood in a few seconds.",
    fallbackSubject: "a meaningful trend with a clear takeaway",
    aspectRatio: "16:9",
    reference: "none",
  },
  {
    id: "packaging-mockup",
    category: "Product",
    title: "Packaging Mockup",
    description: "Turn flat artwork into a realistic package",
    image: "/imgs/studio-samples/03-spice-poster.jpg",
    prompt:
      "Create a production-ready packaging mockup for {subject}. Show the package upright at a refined three-quarter angle, preserve the supplied artwork and typography, use realistic folds, seams and materials, and light it like a premium commercial studio photograph.",
    fallbackSubject: "a modern retail package with distinctive brand artwork",
    aspectRatio: "3:4",
    reference: "recommended",
  },
  {
    id: "food-hero-shot",
    category: "Product",
    title: "Food Hero Shot",
    description: "Appetizing menu and delivery photography",
    image: "/imgs/studio-samples/02-seafood-flat-lay.jpg",
    prompt:
      "Create an appetizing commercial food photograph of {subject}. Style the ingredients carefully, use believable steam, gloss and texture, shape the light to reveal freshness, and compose the plate for a premium menu, delivery app or restaurant campaign.",
    fallbackSubject: "a freshly prepared signature dish",
    aspectRatio: "4:5",
    reference: "recommended",
  },
  {
    id: "cosmetic-beauty-shot",
    category: "Product",
    title: "Cosmetic Beauty Shot",
    description: "Glossy skincare and beauty campaign visual",
    image: "/imgs/studio-samples/13-blue-glass-beauty.jpg",
    prompt:
      "Create a luxury beauty product image of {subject}. Use immaculate surfaces, luminous reflections, translucent cosmetic textures, soft color gradients and precise studio highlights while keeping the package shape and branding clearly recognizable.",
    fallbackSubject: "a premium skincare bottle",
    aspectRatio: "4:5",
    reference: "recommended",
  },
  {
    id: "floating-product",
    category: "Product",
    title: "Floating Product",
    description: "Weightless product composition with motion",
    image: "/imgs/studio-samples/05-floating-product.jpg",
    prompt:
      "Create a dynamic floating product composition for {subject}. Suspend the product and a small set of relevant ingredients or accessories in a controlled studio scene, with believable shadows, crisp edges, subtle motion cues and a clean premium background.",
    fallbackSubject: "a colorful consumer product",
    aspectRatio: "1:1",
    reference: "recommended",
  },
  {
    id: "product-size-comparison",
    category: "Product",
    title: "Product Size Comparison",
    description: "Explain scale without losing visual polish",
    image: "/imgs/studio-editorial/08-technical-infographic.jpg",
    prompt:
      "Create a clear product size-comparison visual for {subject}. Show the product beside familiar scale references, preserve accurate proportions, use a clean neutral background, concise measurement callouts and a polished ecommerce infographic layout.",
    fallbackSubject: "a compact everyday device",
    aspectRatio: "4:3",
    reference: "recommended",
  },
  {
    id: "marketplace-main-image",
    category: "Product",
    title: "Marketplace Main Image",
    description: "Clean listing image for ecommerce catalogs",
    image: "/imgs/studio-editorial/01-minimal-product.jpg",
    prompt:
      "Using the reference product, create a marketplace-ready main image. Keep the exact product design, proportions and color, center it on a pure clean background, use even commercial lighting, retain natural contact shadows and remove all unrelated props or text.",
    fallbackSubject: "the supplied product",
    aspectRatio: "1:1",
    reference: "required",
  },
  {
    id: "product-detail-macro",
    category: "Product",
    title: "Product Detail Macro",
    description: "Close-up craftsmanship and material detail",
    image: "/imgs/studio-samples/04-action-camera.jpg",
    prompt:
      "Create a macro product photograph based on the reference image, focusing on {subject}. Preserve the real design while revealing material grain, machining, stitching or surface finish with shallow depth of field and precise premium lighting.",
    fallbackSubject: "the product's most distinctive construction detail",
    aspectRatio: "4:5",
    reference: "required",
  },
  {
    id: "seasonal-promo-banner",
    category: "Ads",
    title: "Seasonal Promo Banner",
    description: "Campaign banner for launches and holidays",
    image: "/imgs/studio-samples/01-watch-campaign.jpg",
    prompt:
      "Create a seasonal promotional banner for {subject}. Build a premium horizontal scene with one clear hero product, relevant seasonal cues, strong contrast, generous headline and offer space, and a composition that stays readable across desktop and mobile crops.",
    fallbackSubject: "a limited-time product promotion",
    aspectRatio: "16:9",
    reference: "recommended",
  },
  {
    id: "doodle-object-ad",
    category: "Ads",
    title: "Doodle Object Ad",
    description: "Real object mixed with playful line art",
    image: "/imgs/studio-samples/03-spice-poster.jpg",
    prompt:
      "Create a clever minimalist advertisement for {subject}. Place one realistic hero object on a clean background and surround it with purposeful hand-drawn ink doodles that communicate the main benefit, leaving a strong area for a short headline and logo.",
    fallbackSubject: "a playful everyday product",
    aspectRatio: "4:5",
    reference: "recommended",
  },
  {
    id: "billboard-campaign",
    category: "Ads",
    title: "Billboard Campaign",
    description: "Simple high-impact outdoor advertising",
    image: "/imgs/studio-editorial/03-camera-lens-poster.jpg",
    prompt:
      "Design an outdoor billboard concept for {subject}. Use one instantly understandable visual idea, an oversized focal subject, extremely clear silhouette and contrast, minimal detail, and protected space for a headline that can be read at a distance.",
    fallbackSubject: "a bold new product launch",
    aspectRatio: "16:9",
    reference: "recommended",
  },
  {
    id: "before-after-ad",
    category: "Ads",
    title: "Before & After Ad",
    description: "Side-by-side transformation campaign",
    image: "/imgs/background-remover-v2/product-after.webp",
    prompt:
      "Create a polished before-and-after advertising visual from the supplied reference for {subject}. Use a balanced split layout, identical camera framing, clear transformation contrast, realistic continuity, and restrained space for benefit copy and a CTA.",
    fallbackSubject: "a visible product or service transformation",
    aspectRatio: "4:5",
    reference: "required",
  },
  {
    id: "app-launch-ad",
    category: "Ads",
    title: "App Launch Ad",
    description: "Mobile-first software campaign creative",
    image: "/imgs/studio-editorial/05-mobile-phone.jpg",
    prompt:
      "Create a mobile-first launch advertisement for {subject}. Feature a crisp phone or interface hero, one memorable product benefit, energetic but controlled lighting, bold brand color, and safe space for a short launch headline and store badges.",
    fallbackSubject: "a useful new mobile application",
    aspectRatio: "9:16",
    reference: "recommended",
  },
  {
    id: "food-promotion-poster",
    category: "Ads",
    title: "Food Promotion Poster",
    description: "Restaurant offer with rich food styling",
    image: "/imgs/studio-samples/02-seafood-flat-lay.jpg",
    prompt:
      "Design a restaurant promotion poster for {subject}. Make the food the dominant appetite appeal, use rich texture and directional light, include a clean area for the offer and price, and keep the composition bold enough for delivery apps and storefront displays.",
    fallbackSubject: "a limited-time signature meal",
    aspectRatio: "4:5",
    reference: "recommended",
  },
  {
    id: "automotive-ad",
    category: "Ads",
    title: "Automotive Ad",
    description: "Cinematic vehicle campaign frame",
    image: "/imgs/studio-editorial/02-porsche-poster.jpg",
    prompt:
      "Create a cinematic automotive advertisement for {subject}. Preserve the vehicle design, use a confident low camera angle, controlled reflections, believable environment motion, premium color grading and open space for a concise campaign line.",
    fallbackSubject: "a performance vehicle on an open road",
    aspectRatio: "16:9",
    reference: "recommended",
  },
  {
    id: "linkedin-carousel-cover",
    category: "Social",
    title: "LinkedIn Carousel Cover",
    description: "Professional insight-led first slide",
    image: "/imgs/studio-editorial/08-technical-infographic.jpg",
    prompt:
      "Create a professional LinkedIn carousel cover about {subject}. Lead with one strong visual metaphor, use a structured editorial layout, credible business styling, high contrast and generous room for a short title that remains readable in the feed.",
    fallbackSubject: "a practical business insight",
    aspectRatio: "4:5",
    reference: "none",
  },
  {
    id: "podcast-cover",
    category: "Social",
    title: "Podcast Cover",
    description: "Recognizable square artwork for a show",
    image: "/imgs/studio-editorial/09-music-collage.jpg",
    prompt:
      "Create distinctive square podcast cover art for {subject}. Use one recognizable visual identity, clear tonal contrast, confident framing and a protected title zone that remains readable at thumbnail size without rendering unnecessary text.",
    fallbackSubject: "a thoughtful culture and technology podcast",
    aspectRatio: "1:1",
    reference: "none",
  },
  {
    id: "newsletter-header",
    category: "Social",
    title: "Newsletter Header",
    description: "Editorial banner with room for a title",
    image: "/imgs/studio-samples/08-paper-cut.jpg",
    prompt:
      "Create an editorial newsletter header about {subject}. Use a wide visual story, refined illustration or photography, subtle brand accents and ample negative space for the newsletter name and issue title across desktop and email crops.",
    fallbackSubject: "a weekly creative industry briefing",
    aspectRatio: "16:9",
    reference: "none",
  },
  {
    id: "story-announcement",
    category: "Social",
    title: "Story Announcement",
    description: "Vertical launch or event story visual",
    image: "/imgs/studio-samples/12-retro-summer.jpg",
    prompt:
      "Create a vertical social story announcing {subject}. Use a strong top-to-bottom visual rhythm, one clear focal image, energetic brand color, safe zones for platform UI, and room for a short title, date and CTA.",
    fallbackSubject: "an upcoming product launch or live event",
    aspectRatio: "9:16",
    reference: "none",
  },
  {
    id: "quote-card",
    category: "Social",
    title: "Quote Card",
    description: "Simple branded thought-leadership post",
    image: "/imgs/studio-samples/08-paper-cut.jpg",
    prompt:
      "Create a refined social quote-card background for {subject}. Use a restrained visual motif, excellent contrast, generous typographic space, subtle brand framing and a balanced square composition designed for a short quote and attribution added later.",
    fallbackSubject: "a memorable idea about creativity",
    aspectRatio: "1:1",
    reference: "none",
  },
  {
    id: "event-countdown",
    category: "Social",
    title: "Event Countdown",
    description: "Urgent vertical countdown graphic",
    image: "/imgs/studio-editorial/10-fisheye-poster.jpg",
    prompt:
      "Create a vertical event countdown visual for {subject}. Build urgency with bold scale, rhythmic graphic elements and strong contrast while preserving clean zones for the countdown number, event name, date and registration CTA.",
    fallbackSubject: "a major creative event launching soon",
    aspectRatio: "9:16",
    reference: "none",
  },
  {
    id: "pinterest-pin",
    category: "Social",
    title: "Pinterest Pin",
    description: "Tall inspirational visual with clear hierarchy",
    image: "/imgs/studio-editorial/04-fujifilm-lifestyle.jpg",
    prompt:
      "Create a tall Pinterest-ready visual about {subject}. Use an aspirational hero image, layered but uncluttered composition, clear vertical reading order and protected space for a concise title and website mark.",
    fallbackSubject: "a useful lifestyle idea or creative tutorial",
    aspectRatio: "2:3",
    reference: "none",
  },
  {
    id: "passport-portrait",
    category: "Portrait",
    title: "Clean ID Portrait",
    description: "Neutral, evenly lit identity portrait",
    image: "/imgs/studio-editorial/12-fresnel-portrait.jpg",
    prompt:
      "Using the supplied portrait, create a clean identity-style headshot. Preserve the person's exact facial identity, use a neutral expression, even frontal lighting, natural skin texture, centered shoulders and a plain light background without beauty filters or stylized distortion.",
    fallbackSubject: "the person in the reference image",
    aspectRatio: "4:5",
    reference: "required",
  },
  {
    id: "vintage-hollywood-portrait",
    category: "Portrait",
    title: "Vintage Hollywood Portrait",
    description: "Classic monochrome studio glamour",
    image: "/imgs/studio-editorial/15-vintage-editorial.jpg",
    prompt:
      "Create a vintage Hollywood studio portrait of {subject}. Use sculpted black-and-white light, elegant wardrobe, subtle film grain, controlled highlights, timeless posing and a refined mid-century publicity-photo composition.",
    fallbackSubject: "a charismatic film star",
    aspectRatio: "4:5",
    reference: "recommended",
  },
  {
    id: "street-style-portrait",
    category: "Portrait",
    title: "Street Style Portrait",
    description: "Natural fashion portrait in the city",
    image: "/imgs/studio-editorial/14-street-photographer.jpg",
    prompt:
      "Create a candid street-style portrait of {subject}. Use an authentic urban location, natural movement, confident wardrobe styling, realistic daylight, subtle background activity and editorial framing that feels observed rather than staged.",
    fallbackSubject: "a stylish creative professional",
    aspectRatio: "4:5",
    reference: "recommended",
  },
  {
    id: "beauty-closeup",
    category: "Portrait",
    title: "Beauty Close-up",
    description: "High-detail skin and makeup campaign",
    image: "/imgs/studio-editorial/13-laser-portrait.jpg",
    prompt:
      "Create a premium beauty close-up of {subject}. Preserve realistic pores and facial structure, use deliberate makeup and color accents, precise catchlights, soft falloff and immaculate editorial retouching without plastic skin.",
    fallbackSubject: "a beauty model with expressive makeup",
    aspectRatio: "4:5",
    reference: "recommended",
  },
  {
    id: "fantasy-character-portrait",
    category: "Portrait",
    title: "Fantasy Character Portrait",
    description: "Story-rich hero character concept",
    image: "/imgs/studio-editorial/16-red-studio-portrait.jpg",
    prompt:
      "Create a story-rich fantasy character portrait of {subject}. Define culture through wardrobe and materials, use cinematic world lighting, expressive but believable features, symbolic details and a focused hero composition suitable for a game or film concept.",
    fallbackSubject: "an original guardian from a forgotten city",
    aspectRatio: "4:5",
    reference: "none",
  },
  {
    id: "outfit-change",
    category: "Edit",
    title: "Change Outfit",
    description: "Replace clothing while preserving identity",
    image: "/imgs/studio-samples/07-creator-fashion.jpg",
    prompt:
      "Change only the outfit in the supplied portrait to {subject}. Preserve the person's identity, face, pose, body proportions, hands, camera angle and background; make the new clothing fit naturally with correct fabric folds, lighting and occlusion.",
    fallbackSubject: "a refined modern tailored outfit",
    aspectRatio: "auto",
    reference: "required",
  },
  {
    id: "object-removal",
    category: "Edit",
    title: "Remove an Object",
    description: "Erase distractions and rebuild the scene",
    image: "/imgs/background-remover-v2/portrait-after.webp",
    prompt:
      "Remove {subject} from the supplied image and reconstruct the hidden background naturally. Preserve every unrelated person and object, match surrounding texture, perspective, grain, shadows and lighting, and leave no visible fill artifacts.",
    fallbackSubject: "the distracting object in the foreground",
    aspectRatio: "auto",
    reference: "required",
  },
  {
    id: "colorize-old-photo",
    category: "Edit",
    title: "Colorize Old Photo",
    description: "Historically restrained natural color",
    image: "/images/affinity-studio/ba/up-watch-after.webp",
    prompt:
      "Colorize the supplied historical photograph with restrained, period-appropriate color. Preserve faces, clothing, architecture, grain and original contrast; use believable skin tones and materials without changing composition or inventing modern details. {subject}",
    fallbackSubject: "Favor historically plausible muted colors.",
    aspectRatio: "auto",
    reference: "required",
  },
  {
    id: "day-to-night",
    category: "Edit",
    title: "Day to Night",
    description: "Relight an existing scene after dark",
    image: "/imgs/showcases/5.webp",
    prompt:
      "Transform the supplied daytime scene into {subject}. Preserve all geometry and objects while changing the sky, ambient exposure, practical lights, reflections and shadows consistently so the result feels photographed at the new time of day.",
    fallbackSubject: "a believable cinematic evening scene",
    aspectRatio: "auto",
    reference: "required",
  },
  {
    id: "photo-relighting",
    category: "Edit",
    title: "Photo Relighting",
    description: "Change light direction without changing content",
    image: "/images/affinity-studio/studio-portrait.webp",
    prompt:
      "Relight the supplied image with {subject}. Keep identity, pose, objects and camera framing unchanged; rebuild highlights, cast shadows, bounce light and reflections coherently while retaining realistic material and skin texture.",
    fallbackSubject: "soft cinematic window light from the left",
    aspectRatio: "auto",
    reference: "required",
  },
  {
    id: "bento-grid-infographic",
    category: "Infographic",
    title: "Bento Grid Infographic",
    description: "Modular feature story in compact cards",
    image: "/imgs/studio-editorial/08-technical-infographic.jpg",
    prompt:
      "Create a polished bento-grid infographic about {subject}. Use one large hero module and 5 to 7 supporting cards, consistent spacing, short headings, simple icons, clear information priority and a cohesive color system with highly legible text areas.",
    fallbackSubject: "the key benefits of a modern product",
    aspectRatio: "1:1",
    reference: "none",
  },
  {
    id: "comparison-chart",
    category: "Infographic",
    title: "Comparison Chart",
    description: "Side-by-side options and tradeoffs",
    image: "/imgs/studio-editorial/08-technical-infographic.jpg",
    prompt:
      "Create a clear visual comparison of {subject}. Use aligned columns, consistent criteria, simple icons, concise labels, honest visual scales and a highlighted takeaway without decorative elements that compete with the information.",
    fallbackSubject: "three practical options with distinct strengths",
    aspectRatio: "16:9",
    reference: "none",
  },
  {
    id: "recipe-card",
    category: "Infographic",
    title: "Recipe Card",
    description: "Ingredients and steps in one visual",
    image: "/imgs/studio-samples/02-seafood-flat-lay.jpg",
    prompt:
      "Create an illustrated recipe card for {subject}. Show a finished-dish hero, a concise ingredient section, 4 to 6 numbered steps, consistent food icons, readable spacing and warm appetizing color while avoiding dense paragraphs.",
    fallbackSubject: "a simple seasonal meal",
    aspectRatio: "4:5",
    reference: "none",
  },
  {
    id: "timeline-infographic",
    category: "Infographic",
    title: "Timeline Infographic",
    description: "Explain milestones in chronological order",
    image: "/imgs/studio-editorial/08-technical-infographic.jpg",
    prompt:
      "Create a chronological timeline infographic about {subject}. Use 5 to 8 clearly ordered milestones, consistent date markers, short captions, visual connectors and one strong concluding insight in a clean horizontal editorial layout.",
    fallbackSubject: "the evolution of an important technology",
    aspectRatio: "16:9",
    reference: "none",
  },
  {
    id: "mind-map",
    category: "Infographic",
    title: "Mind Map",
    description: "Turn an idea into clear connected branches",
    image: "/imgs/studio-samples/08-paper-cut.jpg",
    prompt:
      "Create a mind map for {subject}. Place the core idea in the center, group related concepts into 4 to 6 color-coded branches, use concise node labels, consistent connectors, simple visual symbols and ample whitespace.",
    fallbackSubject: "a creative project plan",
    aspectRatio: "16:9",
    reference: "none",
  },
  {
    id: "logo-concept",
    category: "Brand",
    title: "Logo Concept",
    description: "Simple memorable mark exploration",
    image: "/imgs/studio-editorial/07-optical-logo.jpg",
    prompt:
      "Create a concise logo concept for {subject}. Build one memorable geometric or symbolic idea, use clean vector-like shapes, strong silhouette, minimal colors and balanced negative space; present the mark alone without mockups or illegible small text.",
    fallbackSubject: "a forward-looking creative technology brand",
    aspectRatio: "1:1",
    reference: "none",
  },
  {
    id: "brand-moodboard",
    category: "Brand",
    title: "Brand Moodboard",
    description: "Color, texture and visual direction board",
    image: "/imgs/studio-editorial/09-music-collage.jpg",
    prompt:
      "Create a cohesive brand moodboard for {subject}. Combine a focused color palette, material textures, typography direction, photography cues and 2 to 3 graphic motifs in an editorial board with consistent spacing and a clearly recognizable tone.",
    fallbackSubject: "a premium but approachable lifestyle brand",
    aspectRatio: "4:3",
    reference: "none",
  },
  {
    id: "packaging-identity-board",
    category: "Brand",
    title: "Packaging Identity Board",
    description: "One identity across a product family",
    image: "/imgs/studio-samples/03-spice-poster.jpg",
    prompt:
      "Create a packaging identity presentation for {subject}. Show a coordinated family of 3 to 5 packages with consistent logo placement, hierarchy, color coding and material choices, arranged as a clean brand-system board with realistic mockup lighting.",
    fallbackSubject: "a modern food or wellness product family",
    aspectRatio: "4:3",
    reference: "recommended",
  },
  {
    id: "landing-page-hero",
    category: "UI",
    title: "Landing Page Hero",
    description: "High-converting product hero concept",
    image: "/imgs/studio-editorial/05-mobile-phone.jpg",
    prompt:
      "Design a polished landing-page hero for {subject}. Use a clear product value proposition area, one dominant product visual, concise supporting proof, an obvious primary CTA, balanced navigation and responsive-safe composition in a modern production-ready interface style.",
    fallbackSubject: "an AI-powered creative application",
    aspectRatio: "16:9",
    reference: "none",
  },
  {
    id: "mobile-app-screen",
    category: "UI",
    title: "Mobile App Screen",
    description: "Focused mobile product interface",
    image: "/imgs/studio-editorial/05-mobile-phone.jpg",
    prompt:
      "Design a high-fidelity mobile app screen for {subject}. Use a clear primary task, thumb-friendly controls, strong visual hierarchy, consistent spacing, accessible contrast and realistic content within a refined native mobile interface.",
    fallbackSubject: "a personal creative project dashboard",
    aspectRatio: "9:16",
    reference: "none",
  },
  {
    id: "dashboard-concept",
    category: "UI",
    title: "Dashboard Concept",
    description: "Data-rich interface with clear priorities",
    image: "/imgs/studio-editorial/08-technical-infographic.jpg",
    prompt:
      "Design a production-ready dashboard for {subject}. Organize key metrics, trends and actions into a clear hierarchy, use consistent cards and charts, restrained color, readable density, accessible contrast and an efficient desktop grid.",
    fallbackSubject: "a creative team's content performance workspace",
    aspectRatio: "16:9",
    reference: "none",
  },
];

const IMAGE_STYLES: Array<{
  id: ImageStyleId;
  name: string;
  description: string;
  preview?: {
    sheet: 1 | 2 | 3;
    column: 0 | 1 | 2;
    row: 0 | 1;
  };
}> = [
  {
    id: "auto",
    name: "Auto",
    description: "Keep the prompt's natural direction",
  },
  {
    id: "design",
    name: "Design",
    description: "Clean shapes and graphic composition",
    preview: { sheet: 1, column: 0, row: 0 },
  },
  {
    id: "game-art-2d",
    name: "2D Game Art",
    description: "Colorful illustrated game-world styling",
    preview: { sheet: 1, column: 1, row: 0 },
  },
  {
    id: "animation-3d",
    name: "3D Animation",
    description: "Expressive character with polished depth",
    preview: { sheet: 1, column: 2, row: 0 },
  },
  {
    id: "photography",
    name: "Photography",
    description: "Natural light and realistic detail",
    preview: { sheet: 1, column: 0, row: 1 },
  },
  {
    id: "abstract",
    name: "Abstract",
    description: "Bold geometry, texture and expressive color",
    preview: { sheet: 1, column: 1, row: 1 },
  },
  {
    id: "cinematic",
    name: "Cinematic",
    description: "Dramatic light and filmic color",
    preview: { sheet: 1, column: 2, row: 1 },
  },
  {
    id: "aerial-photography",
    name: "Aerial Photography",
    description: "Dramatic top-down camera perspective",
    preview: { sheet: 2, column: 0, row: 0 },
  },
  {
    id: "realistic",
    name: "Realistic",
    description: "Natural portrait detail and true materials",
    preview: { sheet: 2, column: 1, row: 0 },
  },
  {
    id: "african-bead-art",
    name: "African Bead Art",
    description: "Intricate bead mosaic and rich pattern",
    preview: { sheet: 2, column: 2, row: 0 },
  },
  {
    id: "anime",
    name: "Anime",
    description: "Expressive character illustration",
    preview: { sheet: 2, column: 0, row: 1 },
  },
  {
    id: "art-nouveau",
    name: "Art Nouveau",
    description: "Elegant curves and ornamental botanicals",
    preview: { sheet: 2, column: 1, row: 1 },
  },
  {
    id: "comic",
    name: "Comic",
    description: "Bold ink, graphic shadows and energy",
    preview: { sheet: 2, column: 2, row: 1 },
  },
  {
    id: "spray-paint",
    name: "Spray Paint",
    description: "Urban texture, overspray and vivid color",
    preview: { sheet: 3, column: 0, row: 0 },
  },
  {
    id: "cyberpunk",
    name: "Cyberpunk",
    description: "Neon city light and futuristic atmosphere",
    preview: { sheet: 3, column: 1, row: 0 },
  },
  {
    id: "album-cover",
    name: "Album Cover Art",
    description: "Iconic composition with a music identity",
    preview: { sheet: 3, column: 2, row: 0 },
  },
  {
    id: "vintage-tattoo",
    name: "Vintage Tattoo",
    description: "Classic flash lines and aged color",
    preview: { sheet: 3, column: 1, row: 1 },
  },
  {
    id: "pixel-art",
    name: "Pixel Art",
    description: "Crisp 16-bit forms and retro color",
    preview: { sheet: 3, column: 2, row: 1 },
  },
];

function getReferenceLabel(reference: ImageTemplate["reference"]) {
  if (reference === "required") return "Reference required";
  if (reference === "recommended") return "Reference recommended";
  return "Text prompt";
}

const IMAGE_CREATION_AID_SOURCE = "ai_image_creator";

function trackTemplateClick(
  action: "open" | "category" | "preview" | "apply",
  template?: ImageTemplate,
  templateCategory?: TemplateCategory,
) {
  trackAnalyticsEvent("image_template_clicked", {
    action,
    source: IMAGE_CREATION_AID_SOURCE,
    ...(template
      ? {
          templateId: template.id,
          templateName: template.title,
          templateCategory: template.category,
          aspectRatio: template.aspectRatio,
          referenceMode: template.reference,
        }
      : templateCategory
        ? { templateCategory }
        : {}),
  });
}

function trackStyleClick(
  action: "open" | "select",
  style: (typeof IMAGE_STYLES)[number],
) {
  trackAnalyticsEvent("image_style_clicked", {
    action,
    source: IMAGE_CREATION_AID_SOURCE,
    styleId: style.id,
    styleName: style.name,
  });
}

export function ImageTemplatePicker({
  prompt,
  disabled,
  onApply,
}: {
  prompt: string;
  disabled?: boolean;
  onApply: (template: AppliedImageTemplate) => void;
}) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<TemplateCategory>("All");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(IMAGE_TEMPLATES[0].id);

  const visibleTemplates = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return IMAGE_TEMPLATES.filter((template) => {
      const categoryMatches =
        category === "All" || template.category === category;
      const queryMatches =
        !normalizedQuery ||
        `${template.title} ${template.description} ${template.category}`
          .toLowerCase()
          .includes(normalizedQuery);
      return categoryMatches && queryMatches;
    });
  }, [category, query]);

  const selectedTemplate =
    visibleTemplates.find((template) => template.id === selectedId) ||
    visibleTemplates[0] ||
    IMAGE_TEMPLATES[0];

  const applyTemplate = () => {
    const subject = prompt.trim() || selectedTemplate.fallbackSubject;
    const nextPrompt = selectedTemplate.prompt.replace("{subject}", subject);
    onApply({
      id: selectedTemplate.id,
      title: selectedTemplate.title,
      prompt: nextPrompt,
      aspectRatio: selectedTemplate.aspectRatio,
      referenceRequired: selectedTemplate.reference === "required",
    });
    trackTemplateClick("apply", selectedTemplate);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        className="home-image-template-trigger"
        onClick={() => {
          trackTemplateClick("open");
          setOpen(true);
        }}
        disabled={disabled}
        aria-label="Open image templates"
      >
        <LayoutTemplate aria-hidden="true" />
        <span>Templates</span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="home-image-template-dialog"
          overlayClassName="home-image-aid-overlay"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
          }}
        >
          <DialogHeader className="home-image-aid-header">
            <DialogTitle>
              <span>Templates</span>
            </DialogTitle>
            <DialogDescription>
              <span>Start with a proven prompt, then make it yours.</span>
            </DialogDescription>
          </DialogHeader>

          <label className="home-image-template-search">
            <Search aria-hidden="true" />
            <span className="sr-only">Search templates</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search templates"
              aria-label="Search templates"
            />
          </label>

          <div className="home-image-template-categories" role="tablist">
            {TEMPLATE_CATEGORIES.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={category === item}
                data-selected={category === item ? "true" : "false"}
                onClick={() => {
                  trackTemplateClick("category", undefined, item);
                  setCategory(item);
                }}
              >
                <span>{item}</span>
              </button>
            ))}
          </div>

          <div className="home-image-template-layout">
            <div className="home-image-template-grid">
              {visibleTemplates.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  className="home-image-template-card"
                  data-selected={selectedTemplate.id === template.id ? "true" : "false"}
                  onClick={() => {
                    trackTemplateClick("preview", template);
                    setSelectedId(template.id);
                  }}
                >
                  <span className="home-image-template-card__image">
                    <img src={getTemplatePreviewPath(template.id)} alt="" />
                    <span>{getReferenceLabel(template.reference)}</span>
                  </span>
                  <span className="home-image-template-card__body">
                    <strong><span>{template.title}</span></strong>
                    <small><span>{template.description}</span></small>
                  </span>
                  {selectedTemplate.id === template.id ? (
                    <span className="home-image-template-card__check" aria-hidden="true">
                      <Check />
                    </span>
                  ) : null}
                </button>
              ))}
              {visibleTemplates.length === 0 ? (
                <div className="home-image-template-empty">
                  <Search aria-hidden="true" />
                  <strong><span>No templates found</span></strong>
                  <span>Try a different search.</span>
                </div>
              ) : null}
            </div>

            <aside className="home-image-template-detail">
              <img src={getTemplatePreviewPath(selectedTemplate.id)} alt="" />
              <div>
                <span className="home-image-template-detail__category">
                  {selectedTemplate.category}
                </span>
                <h3><span>{selectedTemplate.title}</span></h3>
                <p><span>{selectedTemplate.description}</span></p>
                <ul>
                  <li>
                    <ImagePlus aria-hidden="true" />
                    <span>{getReferenceLabel(selectedTemplate.reference)}</span>
                  </li>
                  <li>
                    <Sparkles aria-hidden="true" />
                    <span>Recommended <span translate="no">{selectedTemplate.aspectRatio}</span></span>
                  </li>
                </ul>
              </div>
              <button type="button" onClick={applyTemplate}>
                <Check aria-hidden="true" />
                <span>Use template</span>
              </button>
            </aside>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ImageStylePicker({
  value,
  disabled,
  onChange,
}: {
  value: ImageStyleId;
  disabled?: boolean;
  onChange: (style: ImageStyleId) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selectedStyle =
    IMAGE_STYLES.find((style) => style.id === value) || IMAGE_STYLES[0];
  const visibleStyles = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return IMAGE_STYLES;
    return IMAGE_STYLES.filter((style) =>
      `${style.name} ${style.description}`
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [query]);

  return (
    <>
      <button
        type="button"
        className="home-image-style-trigger"
        onClick={() => {
          trackStyleClick("open", selectedStyle);
          setOpen(true);
        }}
        disabled={disabled}
        aria-label={`Image style: ${selectedStyle.name}`}
      >
        <Palette aria-hidden="true" />
        <span>Style:</span>
        <strong><span>{selectedStyle.name}</span></strong>
        <ChevronDown aria-hidden="true" />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="home-image-style-dialog"
          overlayClassName="home-image-aid-overlay"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
          }}
        >
          <DialogHeader className="home-image-aid-header">
            <DialogTitle><span>Style</span></DialogTitle>
            <DialogDescription>
              <span>Choose a look. The style is added to your prompt so you can edit it.</span>
            </DialogDescription>
          </DialogHeader>

          <label className="home-image-template-search home-image-style-search">
            <Search aria-hidden="true" />
            <span className="sr-only">Search styles</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search styles"
              aria-label="Search styles"
            />
          </label>

          <div className="home-image-style-grid">
            {visibleStyles.map((style) => (
              <button
                key={style.id}
                type="button"
                className="home-image-style-card"
                data-selected={value === style.id ? "true" : "false"}
                onClick={() => {
                  trackStyleClick("select", style);
                  onChange(style.id);
                  setOpen(false);
                }}
              >
                <span className="home-image-style-card__visual">
                  {style.preview ? (
                    <span
                      className="home-image-style-card__sprite"
                      aria-hidden="true"
                      style={{
                        backgroundImage: `url(/imgs/style-previews/style-sheet-${style.preview.sheet}.webp)`,
                        backgroundPosition: `${style.preview.column * 50}% ${style.preview.row * 100}%`,
                      }}
                    />
                  ) : (
                    <span className="home-image-style-card__auto">
                      <Sparkles aria-hidden="true" />
                    </span>
                  )}
                  {value === style.id ? (
                    <span className="home-image-style-card__check" aria-hidden="true">
                      <Check />
                    </span>
                  ) : null}
                </span>
                <strong><span>{style.name}</span></strong>
                <small><span>{style.description}</span></small>
              </button>
            ))}
            {visibleStyles.length === 0 ? (
              <div className="home-image-template-empty home-image-style-empty">
                <Search aria-hidden="true" />
                <strong><span>No styles found</span></strong>
                <span>Try a different search.</span>
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
