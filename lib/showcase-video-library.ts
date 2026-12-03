export type ShowcaseVideoCategory =
  "UGC / Talking Head" | "Dance" | "Music Video" | "Cinematic";

export type ShowcaseVideo = {
  id: string;
  title: string;
  category: ShowcaseVideoCategory;
  description: string;
  prompt: string;
  videoUrl: string;
  posterUrl: string;
  sourceUrl: string;
  aspectRatio: "16 / 9" | "9 / 16" | "3 / 4" | "4 / 5" | "1 / 1";
};

const showcaseMediaBaseUrl = (
  process.env.NEXT_PUBLIC_SHOWCASE_MEDIA_BASE_URL ||
  "https://pub-7e27f4a2a38a44f8865a5fbb4ae45cba.r2.dev"
).replace(/\/$/, "");

function mediaUrl(path: string) {
  return showcaseMediaBaseUrl ? `${showcaseMediaBaseUrl}${path}` : path;
}

export const SHOWCASE_VIDEOS: ShowcaseVideo[] = [
  {
    id: "ugc-shampoo-review",
    title: "Shampoo UGC Review",
    category: "UGC / Talking Head",
    description: "A natural beauty recommendation filmed like a social ad.",
    prompt:
      'Create a 15-second UGC-style shampoo advertisement that feels authentic, premium, and social-media ready. A confident young woman stands in a bright modern bathroom with soft natural morning light, holds the bottle close to camera, and says: "I have finally found a shampoo that leaves my hair soft, strong, and incredibly shiny." Show the product, rich lather, realistic washing, flowing water, and a final hair reveal. Use natural handheld movement, sincere expressions, accurate lip sync, and keep the bottle label consistent.',
    videoUrl: mediaUrl("/showcase/2026-07/hq/ugc-shampoo.mp4"),
    posterUrl: mediaUrl("/showcase/2026-07/hq/ugc-shampoo-hq.webp"),
    sourceUrl: "https://youmind.com/video-prompts/shampoo-ugc-video-ad-8043",
    aspectRatio: "4 / 5",
  },
  {
    id: "kpop-girl-crush-dance",
    title: "K-Pop Girl Crush",
    category: "Dance",
    description: "Confident solo choreography shot like a premium K-pop MV.",
    prompt:
      "The same adult woman from the reference image performs an intense K-pop girl-crush solo dance with confident hip sways, fluid body waves, sharp waist movements, and natural hair flips. Begin with a smooth 360-degree tracking shot, then alternate full-body choreography, upper-body close-ups, rear three-quarter angles, and dramatic low angles. Keep her face, clothing, and body proportions consistent. Warm skin tones, deep teal shadows, cinematic lighting, subtle film grain, 24 fps.",
    videoUrl: mediaUrl("/showcase/2026-07/hq/dance-kpop-girl-crush.mp4"),
    posterUrl: mediaUrl("/showcase/2026-07/hq/dance-kpop-girl-crush-hq.webp"),
    sourceUrl:
      "https://youmind.com/video-prompts/kpop-girl-crush-dance-video-8070",
    aspectRatio: "3 / 4",
  },
  {
    id: "retro-girl-group-mv",
    title: "Retro Girl Group MV",
    category: "Music Video",
    description: "High-fashion performers on a neon old-town street.",
    prompt:
      "Nighttime retro old-town street, cinematic high-fashion girl-group music video, shallow depth of field, cool-warm color grade. The camera arcs between four members under streetlights, shifting focus from foreground close-ups to mid-ground entrances. End on a rising wide shot as all four form a power stance. Use stone arches for depth, a trail of streetlights, wet reflective pavement, smooth focus pulls, and polished cinematic CG.",
    videoUrl: mediaUrl("/showcase/2026-07/hq/music-retro-street.mp4"),
    posterUrl: mediaUrl("/showcase/2026-07/hq/music-retro-street-hq.webp"),
    sourceUrl:
      "https://youmind.com/video-prompts/retro-girl-group-music-video-8050",
    aspectRatio: "1 / 1",
  },
  {
    id: "cyber-geisha",
    title: "Cyber Geisha",
    category: "Cinematic",
    description: "A serene neon-rain portrait with a futuristic companion.",
    prompt:
      "Cinematic cyberpunk alley at night during heavy rain, with pink, cyan, and violet neon reflected on wet pavement. A stunning Japanese woman in a modern cyber-geisha outfit gently cradles a fluffy white and silver cat with tiny glowing cybernetic ear implants. Show soft rain droplets on their faces and fur, shallow depth of field, volumetric neon rays, an emotional serene atmosphere, 85mm lens, high contrast, and ultra-detailed cinematic lighting.",
    videoUrl: mediaUrl("/showcase/2026-07/hq/cinematic-cyber-geisha.mp4"),
    posterUrl: mediaUrl("/showcase/2026-07/hq/cinematic-cyber-geisha-hq.webp"),
    sourceUrl: "https://youmind.com/video-prompts/cyber-geisha-neon-rain-8103",
    aspectRatio: "4 / 5",
  },
  {
    id: "skincare-beauty-vlog",
    title: "Skincare Beauty Vlog",
    category: "UGC / Talking Head",
    description:
      "A clean vertical skincare demo with natural creator delivery.",
    prompt:
      'Create a cinematic vertical 9:16 beauty vlog in a bright modern white-tile bathroom. A young adult woman with short platinum-blonde hair looks directly into the phone camera, playfully holds a small yellow rubber duck, then presents an orange skincare serum close to the lens and says: "I honestly cannot believe how good this is." Show a crisp product close-up, one drop of glossy serum on her fingertips, natural application across her cheek, and a final direct-to-camera recommendation. Use clean daylight, realistic skin texture, smooth handheld stabilization, authentic blinking and expressions, clear product detail, accurate lip sync, and premium 4K social-video styling.',
    videoUrl: mediaUrl("/showcase/2026-07/hq/ugc-skincare-vlog.mp4"),
    posterUrl: mediaUrl("/showcase/2026-07/hq/ugc-skincare-vlog-hq.webp"),
    sourceUrl:
      "https://youmind.com/video-prompts/skincare-beauty-vlog-storyboard-prompt-7858",
    aspectRatio: "3 / 4",
  },
  {
    id: "jpop-idol-dance",
    title: "Pink-Sky J-Pop Dance",
    category: "Dance",
    description: "A colorful idol routine with upbeat multi-camera energy.",
    prompt:
      'Create an upbeat J-pop idol dance routine with cool choreography and multiple camera angles. A pink-haired female idol dances and sings: "Sparkling, look, smile! Let us grab our dreams. Jump into the pink sky. My heart will never stop. The future is colorful today too. Ready, set, Happy Days!" Use bright pastel stage lighting, full-body dance coverage, rhythmic close-ups, expressive facial animation, accurate lip sync, and energetic pop-video editing.',
    videoUrl: mediaUrl("/showcase/2026-07/hq/dance-jpop-idol.mp4"),
    posterUrl: mediaUrl("/showcase/2026-07/hq/dance-jpop-idol-hq.webp"),
    sourceUrl: "https://youmind.com/video-prompts/jpop-idol-dance-routine-8087",
    aspectRatio: "3 / 4",
  },
  {
    id: "anime-dj-performance",
    title: "Anime DJ Performance",
    category: "Music Video",
    description:
      "Fisheye club energy driven by bass, lights, and hand movement.",
    prompt:
      "Anime style, 10 seconds, one continuous take. A blonde girl with long pigtails, red ribbons, a sailor uniform, and headphones performs at a crowded club DJ booth. Huge speakers rise behind her while red, blue, purple, and yellow-green spotlights cut through smoke. Use a handheld fisheye camera that swings with the beat as she scratches the turntable, works the faders, dances with her hands, and looks up at camera. Tech-house EDM, heavy kicks, deep bass, scratch sounds, and crowd cheers.",
    videoUrl: mediaUrl("/showcase/2026-07/hq/music-anime-dj.mp4"),
    posterUrl: mediaUrl("/showcase/2026-07/hq/music-anime-dj-hq.webp"),
    sourceUrl:
      "https://youmind.com/video-prompts/anime-dj-girl-club-fisheye-7834",
    aspectRatio: "1 / 1",
  },
  {
    id: "yamato-battle",
    title: "Battleship Under Fire",
    category: "Cinematic",
    description: "Large-scale historical action staged like a war epic.",
    prompt:
      "A bright, high-quality live-action war-film sequence of a massive WWII-era battleship under a wave of carrier-aircraft attacks. Show bombs, torpedoes, white water columns, orange explosions, thick black smoke, and damage accumulating across the dark steel hull before one fatal central explosion. Preserve monumental scale, realistic ocean physics, clear blue sky and sea, dynamic aerial and water-level camera angles, and a decisive cinematic ending.",
    videoUrl: mediaUrl("/showcase/2026-07/hq/cinematic-yamato.mp4"),
    posterUrl: mediaUrl("/showcase/2026-07/hq/cinematic-yamato-hq.webp"),
    sourceUrl:
      "https://youmind.com/video-prompts/yamato-battleship-sinking-video-8083",
    aspectRatio: "1 / 1",
  },
  {
    id: "bedroom-future-house-dance",
    title: "Future House Bedroom Dance",
    category: "Dance",
    description:
      "A vertical bedroom dance performance synchronized to the beat.",
    prompt:
      "Live-action style, a beautiful adult woman with long black hair and fair skin wears a fitted black one-shoulder dress and playfully dances to Future House DJ music. Her choreography includes confident hip sways, smooth arm waves, and clean held poses synchronized precisely with the beat. The camera pushes in and pulls back with the rhythm inside a modern bedroom lit by soft overhead spotlights. Keep the movement fluid, the face consistent, and the lighting warm and atmospheric. Vertical 9:16. Exclude blur, low resolution, noise, watermark, text, logo, distortion, deformation, facial collapse, stiff movement, camera shake, and incorrect proportions.",
    videoUrl: mediaUrl("/showcase/2026-07/hq/dance-bedroom-future-house.mp4"),
    posterUrl: mediaUrl(
      "/showcase/2026-07/hq/dance-bedroom-future-house-hq.jpg",
    ),
    sourceUrl:
      "https://youmind.com/zh-CN/video-prompts/seedance-2-0-dance-video-generation-prompt-1885",
    aspectRatio: "9 / 16",
  },
  {
    id: "kpop-backstage-vlog",
    title: "K-Pop Backstage Vlog",
    category: "UGC / Talking Head",
    description:
      "A relaxed idol beauty vlog filmed before a stage performance.",
    prompt:
      "Create a casual backstage beauty vlog starring Rena, a Korean female idol in her early twenties with long straight black hair, natural makeup, and a glamorous black stage outfit beneath a makeup cape. Film with a handheld full-frame camera that is occasionally propped on the vanity. Show the stylist preparing her hair, quiet mirror moments, natural Korean dialogue, and a final smiling thumbs-up. Use flattering vanity bulbs, realistic skin texture, shallow depth of field, subtle autofocus delay, and candid imperfect framing.",
    videoUrl: mediaUrl("/showcase/2026-07/hq/ugc-kpop-backstage.mp4"),
    posterUrl: mediaUrl("/showcase/2026-07/hq/ugc-kpop-backstage-hq.webp"),
    sourceUrl:
      "https://youmind.com/video-prompts/kpop-idol-backstage-vlog-storyboard-7916",
    aspectRatio: "4 / 5",
  },
  {
    id: "cleopatra-performance",
    title: "Cleopatra Sun & Moon",
    category: "Dance",
    description: "A bold painted performance surrounded by celestial motion.",
    prompt:
      "A woman transforms into a stylized Cleopatra and performs beneath a brilliant white moon and orange sun. Her face is painted in vivid red, blue, yellow, green, black, and white. Her graphic black-and-white hair spreads outward as the moon and sun spin through a purple sky. She sings about happiness, courage, determination, love, and peace with a hopeful smile. Use flowing dance-like movement, bold Japanese poster-art composition, celestial motion, and saturated color.",
    videoUrl: mediaUrl("/showcase/2026-07/hq/dance-cleopatra.mp4"),
    posterUrl: mediaUrl("/showcase/2026-07/hq/dance-cleopatra-hq.webp"),
    sourceUrl:
      "https://youmind.com/video-prompts/cleopatra-japanese-art-motion-8098",
    aspectRatio: "3 / 4",
  },
  {
    id: "knight-stone-titan",
    title: "Knight vs Stone Titan",
    category: "Cinematic",
    description:
      "A lone knight faces a colossal titan above a bottomless canyon.",
    prompt:
      "Premium dark heroic-fantasy, insane sakuga, hyper-dynamic camera choreography, monumental scale, explosive stone physics, dramatic cloth movement, cinematic lighting, clean full narrative ending. 0–4s: A lone armored knight stands on a shattered bridge above a bottomless canyon while a colossal stone titan rises from the ancient ruins. Lightning flashes behind enormous floating mountains. Slow push-in on the knight drawing a glowing sword. 4–8s: The titan brings down one massive fist. The knight sprints forward, jumps across falling bridge fragments and runs along the titan’s arm. Fast tracking shot, rotating camera, extreme scale contrast and powerful impact animation. 8–12s: The knight reaches the titan’s shoulder, dodges sweeping stone spikes and drives the glowing sword into a bright rune beneath its neck. Energy cracks spread across the titan’s entire body. 12–15s: The titan freezes, separates into thousands of glowing stone fragments and falls harmlessly into the canyon. The knight lands on the remaining bridge section and lowers the sword as sunlight breaks through the storm. End on an epic hero frame.",
    videoUrl: mediaUrl("/showcase/2026-07/hq/cinematic-knight-stone-titan.mp4"),
    posterUrl: mediaUrl(
      "/showcase/2026-07/hq/cinematic-knight-stone-titan-hq.jpg",
    ),
    sourceUrl:
      "https://youmind.com/zh-CN/video-prompts/knight-stone-titan-battle-8042",
    aspectRatio: "16 / 9",
  },
  {
    id: "snowy-cabin-solitude",
    title: "Snowy Cabin Solitude",
    category: "Cinematic",
    description:
      "A peaceful winter documentary unfolding around a remote cabin.",
    prompt:
      "Style: Ultra-realistic, cinematic winter documentary, 4K HDR, natural lighting, shallow depth of field, smooth camera movement, soft colour grading, peaceful atmosphere. Maintain the same woman throughout every scene (mid-20s, natural appearance, long dark brown hair tied in a loose ponytail, cream knitted sweater, dark leggings, wool socks, no makeup-heavy look). Scene 1 (0–3s) Aerial drone shot of a small wooden cabin hidden deep inside a snow-covered pine forest. Heavy snow falls gently while warm golden lights glow from the windows. Thin smoke rises from the chimney as the camera slowly descends toward the cabin. Scene 2 (3–6s) Inside the cabin, the same woman sits beside a crackling stone fireplace wrapped in a soft wool blanket, reading a book. Steam rises naturally from a ceramic mug of hot chocolate on a rustic wooden table. Firelight flickers across the room, creating a warm contrast with the cold blue light outside. Scene 3 (6–10s) She opens the wooden front door and steps onto the snowy porch. Snowflakes land softly on her sweater and hair. She smiles, takes a slow deep breath, and looks across the silent forest while the camera gently circles around her. Scene 4 (10–13s) Close-up cinematic shots: boots leaving fresh footprints in untouched snow, her gloved hand brushing snow from pine branches, snowflakes settling on the warm cabin window, and smoke drifting into the crisp winter air. Scene 5 (13–15s) Wide cinematic pullback from the cabin at dusk. Snow continues falling as the glowing cabin becomes smaller among the vast white forest. The scene ends with a calm, peaceful atmosphere and the feeling of complete solitude. Camera: slow drone movements, smooth gimbal tracking, gentle push-ins, macro close-ups, no fast cuts or shaky movement. Audio: gentle wind, soft snowfall ambience, fireplace crackling, distant birds, quiet piano or acoustic instrumental. Colour grade: warm amber tones indoors, cool blue-white winter tones outdoors, creating a cosy contrast. End text: Sometimes the quietest places leave the strongest memories.",
    videoUrl: mediaUrl("/showcase/2026-07/hq/cinematic-snowy-cabin.mp4"),
    posterUrl: mediaUrl("/showcase/2026-07/hq/cinematic-snowy-cabin-hq.jpg"),
    sourceUrl:
      "https://youmind.com/zh-CN/video-prompts/cinematic-snowy-cabin-winter-documentary-8053",
    aspectRatio: "16 / 9",
  },
];

const INNER_PAGE_SHOWCASE_FILLERS: ShowcaseVideo[] = [
  {
    id: "morning-beauty-check-in",
    title: "Morning Beauty Check-in",
    category: "UGC / Talking Head",
    description:
      "A bright, natural creator check-in filmed beside fresh flowers.",
    prompt:
      "Create a polished vertical UGC beauty video featuring a confident adult woman seated on a sunlit terrace beside blooming white roses. She smiles warmly at the camera, introduces her simple morning routine, and naturally gestures toward the product on the table. Use crisp daylight, realistic skin texture, gentle handheld movement, shallow depth of field, accurate facial motion, and premium social-media styling. Keep the city skyline softly visible in the background and preserve consistent facial features throughout.",
    videoUrl: mediaUrl("/showcase/2026-07/hq/ugc-morning-beauty.mp4"),
    posterUrl: mediaUrl("/showcase/2026-07/hq/ugc-morning-beauty.webp"),
    sourceUrl: mediaUrl("/showcase/2026-07/hq/ugc-morning-beauty.mp4"),
    aspectRatio: "9 / 16",
  },
  {
    id: "rainy-cabin-retreat",
    title: "Rainy Cabin Retreat",
    category: "Cinematic",
    description:
      "A quiet forest bedroom shaped by rain, warmth, and soft detail.",
    prompt:
      "Create a cinematic vertical scene inside a warm wooden cabin bedroom during a steady forest rain. Begin with a slow push toward the floor-to-ceiling window as raindrops trail across the glass and mist moves between tall pine trees. A soft lamp glows beside an unmade bed covered with chunky knit blankets, an open book, and a steaming ceramic cup. Use realistic rain reflections, subtle fabric movement, gentle depth of field, warm amber interior light against cool green forest tones, smooth camera motion, and crisp high-resolution detail.",
    videoUrl: mediaUrl("/showcase/2026-07/hq/cinematic-rainy-cabin.mp4"),
    posterUrl: mediaUrl("/showcase/2026-07/hq/cinematic-rainy-cabin.webp"),
    sourceUrl: mediaUrl("/showcase/2026-07/hq/cinematic-rainy-cabin.mp4"),
    aspectRatio: "9 / 16",
  },
  {
    id: "freefall-eagle-duet",
    title: "Freefall Eagle Duet",
    category: "Cinematic",
    description: "A skydiver and bald eagle share a spectacular aerial moment.",
    prompt:
      "Create a crisp cinematic aerial sequence of an adult female skydiver and a bald eagle moving together high above a bright sea of clouds. The skydiver wears professional dark flight gear and clear goggles, smiling as the eagle glides close beside her. Use a dynamic wide-angle action camera, realistic wind response in hair and feathers, natural sunlight, detailed cloud layers, stable facial anatomy, smooth synchronized movement, and a sweeping final pullback that reveals the scale of the open sky. High-resolution live-action look, no blur, text, logo, or watermark.",
    videoUrl: mediaUrl("/showcase/2026-07/hq/cinematic-freefall-eagle.mp4"),
    posterUrl: mediaUrl("/showcase/2026-07/hq/cinematic-freefall-eagle.webp"),
    sourceUrl: mediaUrl("/showcase/2026-07/hq/cinematic-freefall-eagle.mp4"),
    aspectRatio: "16 / 9",
  },
];

function rotateVideos(videos: ShowcaseVideo[], offset: number) {
  const normalizedOffset =
    ((offset % videos.length) + videos.length) % videos.length;

  return [
    ...videos.slice(normalizedOffset),
    ...videos.slice(0, normalizedOffset),
  ];
}

export function getShowcaseVideos(offset = 0, limit = SHOWCASE_VIDEOS.length) {
  const rotated = rotateVideos(SHOWCASE_VIDEOS, offset);

  return rotated.slice(0, Math.min(limit, rotated.length));
}

export function getModelPageShowcaseVideos(offset = 0, limit = 16) {
  const videos = [...SHOWCASE_VIDEOS, ...INNER_PAGE_SHOWCASE_FILLERS];
  const rotated = rotateVideos(videos, offset);

  return rotated.slice(0, Math.min(limit, rotated.length));
}
