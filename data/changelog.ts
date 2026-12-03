export type ChangelogEntry = {
  /** Historical development-record date, not a verified production deployment date. */
  date: string;
  category: "New" | "Improved" | "Fixed";
  title: string;
  changes: string[];
  href: string;
  /** Internal provenance; never rendered in the public changelog. */
  sourceCommits: string[];
};

export const changelogEntries: ChangelogEntry[] = [
  {
    "date": "2026-09-15",
    "category": "Improved",
    "title": "More resilient Seed Fast Video generation",
    "changes": [
      "Updated the Seed Fast Video generation engine while retaining support for existing tasks.",
      "Expanded regional video trial availability and improved backup submission and retry handling."
    ],
    "href": "/tools/free-video-generator/",
    "sourceCommits": [
      "5680b7e",
      "d23610c",
      "7e80963"
    ]
  },
  {
    "date": "2026-09-14",
    "category": "Improved",
    "title": "Updated video trials and recovery",
    "changes": [
      "Updated the video model used for eligible regional trials while preserving trial quotas.",
      "Improved trial credit handling and recovery, and adjusted regional generation waits to account for paid orders."
    ],
    "href": "/tools/free-video-generator/",
    "sourceCommits": [
      "ee7ab9c",
      "e7077d6",
      "15900c0"
    ]
  },
  {
    "date": "2026-09-10",
    "category": "Improved",
    "title": "More ways to find AffinityStudio",
    "changes": [
      "Added a Toolso directory link to the footer."
    ],
    "href": "/about/",
    "sourceCommits": [
      "a514e7b"
    ]
  },
  {
    "date": "2026-09-08",
    "category": "New",
    "title": "Six more video workflow guides",
    "changes": [
      "Added dedicated pages for Pippit AI, Digen AI, SnapGen AI, Higgsfield AI, ToonBee AI, and Kira AI.",
      "Each page includes workflow guidance and links to the AffinityStudio studio."
    ],
    "href": "/pippit-ai/",
    "sourceCommits": [
      "bf588e3"
    ]
  },
  {
    "date": "2026-09-07",
    "category": "Improved",
    "title": "Easier navigation between creative tools",
    "changes": [
      "Added visible breadcrumbs and improved related-tool recommendations.",
      "Shared the homepage generator tabs with model pages and added more tool links on the homepage.",
      "Updated footer directory links. PayPal checkout entries were hidden at this point in the product history."
    ],
    "href": "/gpt-image-2/",
    "sourceCommits": [
      "6e6b4e5",
      "7b68a7f",
      "5dcb02f",
      "5c8a2d6",
      "b4c3b5e",
      "995109a",
      "8f968fe"
    ]
  },
  {
    "date": "2026-09-06",
    "category": "Fixed",
    "title": "Smoother uploads and mobile controls",
    "changes": [
      "Improved image upload size validation and failure messages.",
      "Fixed mobile generator settings, text wrapping, and shared button translation coverage.",
      "Adjusted promotion timing to reduce interruptions during creation."
    ],
    "href": "/create/",
    "sourceCommits": [
      "7d87162",
      "6552585",
      "1e5b930"
    ]
  },
  {
    "date": "2026-09-05",
    "category": "Improved",
    "title": "Checkout and generation safeguards",
    "changes": [
      "Enabled Stripe checkout.",
      "Added shared content checks to generation workflows."
    ],
    "href": "/pricing/",
    "sourceCommits": [
      "d13bd9e",
      "02661cf"
    ]
  },
  {
    "date": "2026-08-22",
    "category": "New",
    "title": "Browser-first image cleanup",
    "changes": [
      "Added browser-first processing for background and watermark removal.",
      "Adapted background removal model selection to the device."
    ],
    "href": "/background-remover/",
    "sourceCommits": [
      "dece7aa",
      "704599f"
    ]
  },
  {
    "date": "2026-08-21",
    "category": "Improved",
    "title": "Support contact and checkout updates",
    "changes": [
      "Added a support email in the footer and updated content safety terms.",
      "Changed the visible checkout option to PayPal at this point in the product history. See current pricing for available payment methods."
    ],
    "href": "/pricing/",
    "sourceCommits": [
      "069eea9",
      "57371d1"
    ]
  },
  {
    "date": "2026-08-20",
    "category": "Improved",
    "title": "Stripe checkout entry",
    "changes": [
      "Enabled the Stripe checkout entry for pricing plans. Payment availability was subsequently updated; see the current pricing page."
    ],
    "href": "/pricing/",
    "sourceCommits": [
      "60cd0f4"
    ]
  },
  {
    "date": "2026-08-17",
    "category": "New",
    "title": "Adaptive video prompt optimization",
    "changes": [
      "Added a video prompt optimizer that adapts suggestions to the generation workflow.",
      "Preserved structured Seedance prompts and checked credit balance before optimization."
    ],
    "href": "/create/",
    "sourceCommits": [
      "f87894a",
      "471eecd",
      "09a9494"
    ]
  },
  {
    "date": "2026-08-16",
    "category": "Improved",
    "title": "Temporary checkout availability change",
    "changes": [
      "Temporarily hid the Stripe checkout option. Later entries record subsequent payment changes."
    ],
    "href": "/pricing/",
    "sourceCommits": [
      "6432fef"
    ]
  },
  {
    "date": "2026-08-11",
    "category": "New",
    "title": "Sharing reward review flow",
    "changes": [
      "Added a Reddit sharing reward review flow and made the sharing reward card easier to find."
    ],
    "href": "/tools/free-image-generator/",
    "sourceCommits": [
      "6b7bbd5",
      "e589394"
    ]
  },
  {
    "date": "2026-08-09",
    "category": "Fixed",
    "title": "Seedance audio reference requests",
    "changes": [
      "Fixed the handling of audio in Seedance multimodal generation requests."
    ],
    "href": "/seedance-2-0/",
    "sourceCommits": [
      "aae247e"
    ]
  },
  {
    "date": "2026-08-08",
    "category": "Fixed",
    "title": "Hugging Face connection compatibility",
    "changes": [
      "Corrected the client identifier used by the Hugging Face connection flow."
    ],
    "href": "/tools/free-video-generator/",
    "sourceCommits": [
      "274c5f7"
    ]
  },
  {
    "date": "2026-08-07",
    "category": "Improved",
    "title": "Eight-second Seed Fast trials",
    "changes": [
      "Updated the Seed Fast trial video duration to eight seconds and expanded regional trial availability.",
      "Improved generation status checks and Google sign-in recovery."
    ],
    "href": "/tools/free-video-generator/",
    "sourceCommits": [
      "e8e4e00",
      "627c471",
      "88ac877"
    ]
  },
  {
    "date": "2026-08-06",
    "category": "Fixed",
    "title": "Clearer recovery after generation failures",
    "changes": [
      "Made Hugging Face recovery actions more explicit after free generation failures.",
      "Improved handling of stalled video tasks, rate limits, billing, and completion notifications."
    ],
    "href": "/tools/free-video-generator/",
    "sourceCommits": [
      "113e3f5",
      "cbb5915",
      "ee83027",
      "6ba6975",
      "d6a75b5"
    ]
  },
  {
    "date": "2026-08-05",
    "category": "Fixed",
    "title": "Video fallbacks and mobile stability",
    "changes": [
      "Added backup video generation paths and aligned fallback video duration handling.",
      "Fixed clipped loading previews and improved creation action layouts.",
      "Improved mobile sign-in, translated-page stability, and pricing overlay placement."
    ],
    "href": "/create/",
    "sourceCommits": [
      "0dc585f",
      "b068e32",
      "1d3302f",
      "198c4ed",
      "b6b3600",
      "bd8b1a0",
      "14eff44"
    ]
  },
  {
    "date": "2026-08-04",
    "category": "New",
    "title": "Connected quotas and more video guides",
    "changes": [
      "Added a persistent Hugging Face quota connection for video, then extended it to image and music workflows.",
      "Added video workflow pages including DreamFace, Dreamina, Luma Dream Machine, Lumina, Pika, Magic Light, Vibes, DeeVid, Jimeng, PixVerse, ViewMax, Vidu, Viggle, and OpenArt.",
      "Updated pricing plans, annual discounts, and enterprise plan presentation."
    ],
    "href": "/tools/free-video-generator/",
    "sourceCommits": [
      "b603b19",
      "a8c1fde",
      "ac99591",
      "c0d3b8a",
      "3f8a05e"
    ]
  },
  {
    "date": "2026-08-03",
    "category": "Fixed",
    "title": "Mobile results and dialog focus",
    "changes": [
      "Refined mobile result actions and improved sharing reward visibility.",
      "Prevented dialogs from unexpectedly focusing inputs and opening the mobile keyboard."
    ],
    "href": "/tools/free-image-generator/",
    "sourceCommits": [
      "55c301a",
      "f3d81be",
      "8a1b746",
      "515adaa"
    ]
  },
  {
    "date": "2026-08-02",
    "category": "New",
    "title": "Templates, sharing, and free music",
    "changes": [
      "Added editable image styles, image templates, creation sharing, and more result actions.",
      "Added a free music generator and free generator tabs on the homepage.",
      "Redesigned image history as a responsive list and improved free image generation recovery.",
      "Adjusted default video models by account tier, set Seedance 2 defaults to 720p, and improved mobile menu scrolling."
    ],
    "href": "/tools/free-music-generator/",
    "sourceCommits": [
      "5caa2ac",
      "d1b1e72",
      "685aa2f",
      "bbb32e6",
      "acc7b20",
      "7919542",
      "3a741da",
      "851b805",
      "debc3e0"
    ]
  },
  {
    "date": "2026-08-01",
    "category": "New",
    "title": "Seed Fast Video and more image tools",
    "changes": [
      "Added the Seed Fast Video trial model and introductory prompts for new visitors.",
      "Added dedicated pages for background removal, watermark removal, Upscale Media, Picsart, Deep AI, Leonardo, and Vivago workflows.",
      "Improved image galleries, batch upscaling history, and image generation recovery."
    ],
    "href": "/watermark-remover/",
    "sourceCommits": [
      "f451b3a",
      "b803565",
      "1d316fd",
      "664b17f",
      "756f2b1",
      "5d90ea8",
      "5ab022e"
    ]
  },
  {
    "date": "2026-07-31",
    "category": "New",
    "title": "Regional video trials and refreshed pricing",
    "changes": [
      "Added country-based video trial credits and refreshed pricing layouts.",
      "Added Dola AI Video and Upscayl pages.",
      "Added in-view showcase video playback and a post-login upgrade offer."
    ],
    "href": "/upscayl/",
    "sourceCommits": [
      "5d4af06",
      "0d972da",
      "478daa6",
      "dd5f28e",
      "160884b"
    ]
  },
  {
    "date": "2026-07-30",
    "category": "Improved",
    "title": "Inline results and more model pages",
    "changes": [
      "Kept homepage generation results inline and redesigned the sign-in modal.",
      "Added Creen AI, Domo AI, Hailuo 03, and Kling 3.5 pages with related-tool links.",
      "Raised the free tools daily IP limit to ten at this point in the product history and refreshed example galleries."
    ],
    "href": "/domo-ai/",
    "sourceCommits": [
      "2166c6e",
      "0ed14ec",
      "6c76c1b",
      "7b12c88",
      "f37f921"
    ]
  },
  {
    "date": "2026-07-29",
    "category": "New",
    "title": "Dedicated free generators and model guides",
    "changes": [
      "Added AffinityStudio free image and video tool pages with daily usage limits.",
      "Added Nano Banana, GPT Image 2, Flow AI Video, Seedance 2.0, and Seedance 2.5 pages.",
      "Improved image generation fallback routing and made generation button labels shorter."
    ],
    "href": "/tools/free-image-generator/",
    "sourceCommits": [
      "9bac95e",
      "8a012d4",
      "86f7938",
      "a63c031"
    ]
  },
  {
    "date": "2026-07-28",
    "category": "Fixed",
    "title": "Reliable purchase credits and image downloads",
    "changes": [
      "Prevented duplicate purchase credit grants and made credit fulfillment safer to retry.",
      "Improved feedback when downloading images."
    ],
    "href": "/pricing/",
    "sourceCommits": [
      "ab0ce6f",
      "0082a05",
      "053e089"
    ]
  },
  {
    "date": "2026-07-27",
    "category": "Fixed",
    "title": "Sign-in recovery and mobile checkout",
    "changes": [
      "Improved recovery from Google sign-in callback errors.",
      "Improved the mobile pricing checkout experience."
    ],
    "href": "/pricing/",
    "sourceCommits": [
      "e1cdebe",
      "08cfcbb"
    ]
  },
  {
    "date": "2026-07-26",
    "category": "Fixed",
    "title": "Retrying interrupted media uploads",
    "changes": [
      "Added retries for transient media upload failures."
    ],
    "href": "/create/",
    "sourceCommits": [
      "922c920"
    ]
  },
  {
    "date": "2026-07-25",
    "category": "Fixed",
    "title": "Consent recovery and prompt feedback",
    "changes": [
      "Improved consent cache recovery and feedback around generator prompts."
    ],
    "href": "/create/",
    "sourceCommits": [
      "19daecd"
    ]
  },
  {
    "date": "2026-07-24",
    "category": "New",
    "title": "Gemini Video workflow page",
    "changes": [
      "Added a dedicated Gemini Video generator page with examples and workflow guidance."
    ],
    "href": "/gemini-video-generator/",
    "sourceCommits": [
      "19291eb"
    ]
  },
  {
    "date": "2026-07-23",
    "category": "New",
    "title": "Gemini AI Photo Editor page",
    "changes": [
      "Added a dedicated Gemini AI Photo Editor page for prompt-based photo editing workflows."
    ],
    "href": "/gemini-ai-photo-editor/",
    "sourceCommits": [
      "2ea24a9"
    ]
  },
  {
    "date": "2026-07-22",
    "category": "Improved",
    "title": "Updated introductory video credits",
    "changes": [
      "Updated free video access rules and introduced a 60-credit grant at this point in the product history. Current trial eligibility and allowances may differ."
    ],
    "href": "/tools/free-video-generator/",
    "sourceCommits": [
      "9f798ed"
    ]
  },
  {
    "date": "2026-07-21",
    "category": "Fixed",
    "title": "Mobile studio and generation recovery",
    "changes": [
      "Improved mobile uploads, model selection, video settings, and preview behavior.",
      "Improved sign-in draft recovery, retries, and direct media downloads.",
      "Aligned displayed video credits with charges, refined concurrency checks, and updated pricing and credit presentation."
    ],
    "href": "/create/",
    "sourceCommits": [
      "0485f31",
      "09bbda4",
      "52ab913",
      "c452253",
      "e7359c0",
      "6e72e6f",
      "069bcb2",
      "8a9b3b4"
    ]
  },
  {
    "date": "2026-07-20",
    "category": "New",
    "title": "Dedicated creation workspace",
    "changes": [
      "Added the create workspace and an image model selector.",
      "Refined the homepage showcase, reference image uploads, and generation handoff.",
      "Added a brand upgrade information page."
    ],
    "href": "/create/",
    "sourceCommits": [
      "916ba48",
      "865a755",
      "fcb6cae",
      "3cc4b60",
      "681b7ca"
    ]
  },
  {
    "date": "2026-07-19",
    "category": "Improved",
    "title": "Responsive creative studio and showcases",
    "changes": [
      "Redesigned the responsive generation studio and added image and video showcase tabs.",
      "Added a responsive video showcase carousel and refined compact generation controls."
    ],
    "href": "/",
    "sourceCommits": [
      "fcec09f",
      "16a66e3",
      "0d3ba2d",
      "857dc0e"
    ]
  },
  {
    "date": "2026-07-18",
    "category": "New",
    "title": "AffinityStudio beginnings",
    "changes": [
      "The earliest available project record introduces the AffinityStudio creative platform.",
      "Added a full-width dark landing experience."
    ],
    "href": "/",
    "sourceCommits": [
      "718abf3",
      "2929e9e"
    ]
  }
];
