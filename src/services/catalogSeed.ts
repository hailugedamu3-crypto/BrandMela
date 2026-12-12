import type { ServiceType } from '../types/boostora.ts';

export interface SeedPlatform {
  id: string;
  slug: string;
  nameEn: string;
  nameAm: string;
  iconKey: string;
  sortOrder: number;
}

export interface SeedCategory {
  id: string;
  slug: string;
  nameEn: string;
  nameAm: string;
  descriptionEn: string;
  descriptionAm: string;
  iconKey: string;
  sortOrder: number;
}

export interface SeedService {
  id: string;
  platformId: string;
  categoryId: string;
  serviceType: ServiceType;
  nameEn: string;
  nameAm: string;
  descriptionEn: string;
  descriptionAm: string;
  requirementsEn: string;
  requirementsAm: string;
  priceCents: number;
  minQty: number;
  maxQty: number;
  deliveryTimeHours: number;
  sortOrder: number;
}

export const DEFAULT_PLATFORMS: SeedPlatform[] = [
  { id: 'plat_tiktok', slug: 'tiktok', nameEn: 'TikTok', nameAm: 'ቲክቶክ', iconKey: 'video', sortOrder: 1 },
  { id: 'plat_telegram', slug: 'telegram', nameEn: 'Telegram', nameAm: 'ቴሌግራም', iconKey: 'send', sortOrder: 2 },
  { id: 'plat_instagram', slug: 'instagram', nameEn: 'Instagram', nameAm: 'ኢንስታግራም', iconKey: 'camera', sortOrder: 3 },
  { id: 'plat_youtube', slug: 'youtube', nameEn: 'YouTube', nameAm: 'ዩቲዩብ', iconKey: 'play', sortOrder: 4 },
  { id: 'plat_facebook', slug: 'facebook', nameEn: 'Facebook', nameAm: 'ፌስቡክ', iconKey: 'share', sortOrder: 5 },
  { id: 'plat_x', slug: 'x', nameEn: 'X (Twitter)', nameAm: 'ኤክስ (X)', iconKey: 'hash', sortOrder: 6 },
  { id: 'plat_snapchat', slug: 'snapchat', nameEn: 'Snapchat', nameAm: 'ስናፕቻት', iconKey: 'sparkles', sortOrder: 7 },
  { id: 'plat_spotify', slug: 'spotify', nameEn: 'Spotify', nameAm: 'ስፖቲፋይ', iconKey: 'music', sortOrder: 8 },
  { id: 'plat_pinterest', slug: 'pinterest', nameEn: 'Pinterest', nameAm: 'ፒንተረስት', iconKey: 'bookmark', sortOrder: 9 },
  { id: 'plat_discord', slug: 'discord', nameEn: 'Discord', nameAm: 'ዲስኮርድ', iconKey: 'message', sortOrder: 10 },
];

export const DEFAULT_CATEGORIES: SeedCategory[] = [
  {
    id: 'cat_design',
    slug: 'content_design',
    nameEn: 'Content Design',
    nameAm: 'የይዘት ዲዛይን',
    descriptionEn: 'Brand graphics, carousels, thumbnails, and channel visual kits.',
    descriptionAm: 'የብራንድ ዲዛይኖች፣ ካሩሴሎች፣ ተምብኔሎች እና የቻናል ግራፊክስ።',
    iconKey: 'palette',
    sortOrder: 1,
  },
  {
    id: 'cat_video',
    slug: 'video_editing',
    nameEn: 'Video Editing',
    nameAm: 'ቪዲዮ ኤዲቲንግ',
    descriptionEn: 'Vertical Reels/TikTok cuts, Amharic/English captions, and YouTube editing.',
    descriptionAm: 'ለTikTok እና Reels አጭር ቪዲዮ ኤዲቲንግ ከአማርኛ/እንግሊዝኛ ጽሑፍ ጋር።',
    iconKey: 'film',
    sortOrder: 2,
  },
  {
    id: 'cat_ads',
    slug: 'ad_campaign_setup',
    nameEn: 'Official Ad Campaign Setup',
    nameAm: 'ሕጋዊ የማስታወቂያ ማዋቀር',
    descriptionEn: 'Official Meta, TikTok, YouTube & X ad manager setup and pixel tracking.',
    descriptionAm: 'ኦፊሴላዊ የMeta፣ TikTok፣ YouTube እና X ማስታወቂያ አካውንት ማዋቀር።',
    iconKey: 'megaphone',
    sortOrder: 3,
  },
  {
    id: 'cat_page',
    slug: 'page_management',
    nameEn: 'Page Management',
    nameAm: 'የገጽ አስተዳደር',
    descriptionEn: 'Editorial content calendars, scheduling, and brand bio optimization.',
    descriptionAm: 'የይዘት ቀን መቁጠሪያ፣ ፖስት ማስተካከያ እና የገጽ ማሳመር።',
    iconKey: 'layout',
    sortOrder: 4,
  },
  {
    id: 'cat_bots',
    slug: 'community_bot_setup',
    nameEn: 'Community & Bot Setup',
    nameAm: 'የማህበረሰብ እና ቦት ማዋቀር',
    descriptionEn: 'Telegram channel automation, Discord server roles, and moderation bots.',
    descriptionAm: 'የቴሌግራም ቦት ማዋቀር፣ የDiscord ሰርቨር መዋቅር እና አውቶሜሽን።',
    iconKey: 'bot',
    sortOrder: 5,
  },
];

export const DEFAULT_SERVICES: SeedService[] = [
  {
    id: 'svc_tiktok_edit',
    platformId: 'plat_tiktok',
    categoryId: 'cat_video',
    serviceType: 'video_editing',
    nameEn: 'Short-Form Vertical Video Edit (Up to 60s)',
    nameAm: 'አጭር የቲክቶክ ቪዲዮ ኤዲቲንግ (እስከ 60 ሰከንድ)',
    descriptionEn: 'Dynamic pacing, color grade, sound balancing, and bilingual Amharic/English kinetic captions from your raw footage.',
    descriptionAm: 'ከላኩት ቪዲዮ ላይ ፈጣን ኤዲቲንግ፣ የድምፅ ማስተካከያ እና የአማርኛ/እንግሊዝኛ ንዑስ ጽሑፍ ማዘጋጀት።',
    requirementsEn: 'Provide a cloud link to raw footage, brand colors, and script/caption language preference.',
    requirementsAm: 'የቪዲዮ ፋይል ሊንክ፣ የብራንድ ቀለም እና የጽሑፍ ቋንቋ ምርጫዎን ይላኩ።',
    priceCents: 85000,
    minQty: 1,
    maxQty: 20,
    deliveryTimeHours: 48,
    sortOrder: 1,
  },
  {
    id: 'svc_telegram_bot',
    platformId: 'plat_telegram',
    categoryId: 'cat_bots',
    serviceType: 'community_bot_setup',
    nameEn: 'Telegram Support & Catalog Bot Setup',
    nameAm: 'የቴሌግራም የደንበኛ እና ካታሎግ ቦት ማዋቀር',
    descriptionEn: 'Configure an official Telegram BotFather bot with welcome menus, bilingual FAQ replies, and admin forwarding.',
    descriptionAm: 'ኦፊሴላዊ የቴሌግራም ቦት ከመግቢያ ሜኑ፣ የአማርኛ/እንግሊዝኛ መልስ እና የአስተዳዳሪ ማስተላለፊያ ጋር ማዋቀር።',
    requirementsEn: 'Provide your Telegram channel handle and menu structure. Never share personal passwords.',
    requirementsAm: 'የቴሌግራም ቻናል ስም እና የሚፈልጉትን የሜኑ ዝርዝር ይላኩ። የግል የይለፍ ቃል አይላኩ።',
    priceCents: 250000,
    minQty: 1,
    maxQty: 5,
    deliveryTimeHours: 72,
    sortOrder: 2,
  },
  {
    id: 'svc_ig_carousel',
    platformId: 'plat_instagram',
    categoryId: 'cat_design',
    serviceType: 'content_design',
    nameEn: 'Instagram Brand Carousel Pack (5 Slides)',
    nameAm: 'የኢንስታግራም ካሩሴል ዲዛይን ጥቅል (5 ስላይዶች)',
    descriptionEn: 'Custom-designed 1080x1350 editorial carousel slides tailored to your brand guidelines with exportable source files.',
    descriptionAm: 'ለብራንድዎ ተስማሚ የሆነ ባለ 5 ስላይድ የኢንስታግራም ፖስት ዲዛይን።',
    requirementsEn: 'Provide your logo, brand palette, copy points for 5 slides, and Instagram handle.',
    requirementsAm: 'ሎጎዎን፣ የቀለም ምርጫ እና ለ5ቱ ስላይዶች የሚገባ ጽሑፍ ይላኩ።',
    priceCents: 120000,
    minQty: 1,
    maxQty: 10,
    deliveryTimeHours: 48,
    sortOrder: 3,
  },
  {
    id: 'svc_yt_thumb',
    platformId: 'plat_youtube',
    categoryId: 'cat_design',
    serviceType: 'content_design',
    nameEn: 'YouTube High-Clarity Thumbnail Design',
    nameAm: 'የዩቲዩብ ተምብኔል ዲዛይን',
    descriptionEn: 'Crisp 1280x720 custom thumbnail composition designed for mobile and desktop legibility.',
    descriptionAm: 'በስልክ እና በኮምፒውተር በግልጽ የሚታይ ፕሮፌሽናል የዩቲዩብ ተምብኔል ዲዛይን።',
    requirementsEn: 'Send video topic, headline text (max 5 words), and any portrait or product photos.',
    requirementsAm: 'የቪዲዮውን ርዕስ፣ አጭር ጽሑፍ እና የሚካተቱ ፎቶዎችን ሊንክ ይላኩ።',
    priceCents: 60000,
    minQty: 1,
    maxQty: 15,
    deliveryTimeHours: 24,
    sortOrder: 4,
  },
  {
    id: 'svc_meta_ads',
    platformId: 'plat_facebook',
    categoryId: 'cat_ads',
    serviceType: 'ad_campaign_setup',
    nameEn: 'Official Meta Business Ad Campaign Setup',
    nameAm: 'ኦፊሴላዊ የMeta (Facebook/IG) ማስታወቂያ ማዋቀር',
    descriptionEn: 'Structured Meta Ads Manager setup, pixel/conversion verification, audience targeting, and ad copy formatting (ad spend billed directly by Meta).',
    descriptionAm: 'በMeta Ads Manager ውስጥ የማስታወቂያ አካውንት፣ ፒክሰል እና ታርጌቲንግ ማዋቀር (የማስታወቂያ ክፍያ በቀጥታ ለMeta ይከፈላል)።',
    requirementsEn: 'Provide Business Manager ID for partner access, campaign objective, and landing URL.',
    requirementsAm: 'የBusiness Manager መለያዎን፣ የማስታወቂያ ዓላማ እና የድረ-ገጽ ሊንክ ይላኩ።',
    priceCents: 350000,
    minQty: 1,
    maxQty: 5,
    deliveryTimeHours: 72,
    sortOrder: 5,
  },
  {
    id: 'svc_discord_server',
    platformId: 'plat_discord',
    categoryId: 'cat_bots',
    serviceType: 'community_bot_setup',
    nameEn: 'Discord Community Architecture & Role Setup',
    nameAm: 'የዲስኮርድ ሰርቨር እና ሚናዎች ማዋቀር',
    descriptionEn: 'Complete channel hierarchy, permission roles, onboarding rules screen, and moderation bot configuration.',
    descriptionAm: 'የዲስኮርድ ቻናሎች፣ የአባላት ሚናዎች እና የመቆጣጠሪያ ቦት ሙሉ ማዋቀር።',
    requirementsEn: 'Provide server invite with temporary setup permission and list of desired channels/roles.',
    requirementsAm: 'የሰርቨር ግብዣ ሊንክ እና የሚፈልጓቸውን የቻናል ዝርዝሮች ይላኩ።',
    priceCents: 220000,
    minQty: 1,
    maxQty: 5,
    deliveryTimeHours: 48,
    sortOrder: 6,
  },
];

export const DEFAULT_ROLES = [
  {
    id: 'super_admin',
    name: 'Super Admin',
    description: 'Full platform governance, role assignment, settings, branding, and system health.',
    permissionKeys: ['*'],
  },
  {
    id: 'finance',
    name: 'Finance Admin',
    description: 'Manual Telebirr/CBE verification, deposit approvals, wallet adjustments, order refunds, and referral payouts.',
    permissionKeys: ['deposits.review', 'wallets.adjust', 'orders.refund', 'referrals.review', 'reports.read'],
  },
  {
    id: 'operations',
    name: 'Operations Admin',
    description: 'Catalog management, order acceptance, delivery fulfillment, and user support.',
    permissionKeys: ['catalog.manage', 'orders.fulfill', 'users.suspend', 'tickets.reply'],
  },
  {
    id: 'support',
    name: 'Support Admin',
    description: 'Customer tickets, user reports, announcements, and account status support.',
    permissionKeys: ['tickets.reply', 'reports.review', 'announcements.manage', 'users.suspend'],
  },
  {
    id: 'viewer',
    name: 'Read-Only Viewer',
    description: 'Read-only visibility into analytics, orders, deposits, and audit logs.',
    permissionKeys: ['dashboard.read', 'audit.read'],
  },
] as const;

export const DEFAULT_LEGAL_CONTENT = {
  aboutEn: `BOOSTORA is an Ethiopian social media creative, technical, and campaign-setup marketplace built for creators, brands, and businesses.\n\nWhat we offer:\n- Custom content design, carousel packs, and channel thumbnails.\n- Short-form & long-form video editing with bilingual Amharic/English captions.\n- Official ad manager and pixel setup (ad spend paid directly to Meta, TikTok, Google, or X).\n- Page management calendars and community / Telegram BotFather setup.\n\nHow it works:\n1. Top up your ETB wallet via Telebirr or CBE and submit the bank reference for manual finance verification.\n2. Choose a service, enter your handle/link and creative brief, and pay transparently from your wallet.\n3. Track status updates and receive final deliverables directly inside your Orders workspace.`,
  aboutAm: `BOOSTORA ለኢትዮጵያ ይዘት ፈጣሪዎች፣ ብራንዶች እና ንግዶች የተዘጋጀ ሕጋዊ የማህበራዊ ሚዲያ የፈጠራ እና የቴክኒክ አገልግሎት ገበያ ነው።\n\nየምናቀርባቸው አገልግሎቶች:\n- የብራንድ ግራፊክ ዲዛይን፣ ካሩሴል እና የዩቲዩብ ተምብኔል።\n- አጭር እና ረጅም የቪዲዮ ኤዲቲንግ ከአማርኛ/እንግሊዝኛ ጽሑፍ ጋር።\n- ኦፊሴላዊ የማስታወቂያ አካውንት እና ፒክሰል ማዋቀር (የማስታወቂያ ወጪ በቀጥታ ለMeta/TikTok ይከፈላል)።\n- የገጽ አስተዳደር እና የቴሌግራም/ዲስኮርድ ቦት ማዋቀር።\n\nአሰራሩ:\n1. በTelebirr ወይም በCBE ገንዘብ አስተላልፈው መለያ ቁጥሩን በዋሌት ገጽ ያስገቡ፤ የፋይናንስ ቡድናችን አመሳክሮ ያጸድቀዋል።\n2. የሚፈልጉትን አገልግሎት መርጠው መመሪያውን በመሙላት ከዋሌትዎ ይዘዙ።\n3. የትዕዛዝ ሂደቱን እና የተጠናቀቁ ፋይሎችን በቀጥታ በትዕዛዝ ገጽዎ ይከታተሉ።`,
  termsEn: `1. Legitimate Services Only: By using BOOSTORA, you agree to order only genuine creative, editing, page management, bot setup, and official ad campaign configuration services.\n2. Prohibited Use: Requests involving fake followers, fake likes, fake views, automated spam, impersonation, harassment, stolen payment references, or illegal content are strictly prohibited and result in immediate account ban.\n3. Cancellations: You may cancel an order for an automatic full wallet refund only while its status is "Requested" before our team accepts and begins production.\n4. Account Integrity: Never share personal social media passwords inside order briefs; use official partner/editor permissions or cloud file links instead.`,
  termsAm: `1. ሕጋዊ አገልግሎቶች ብቻ: BOOSTORAን በመጠቀም እውነተኛ የዲዛይን፣ የቪዲዮ ኤዲቲንግ፣ የገጽ አስተዳደር፣ የቦት ማዋቀር እና ኦፊሴላዊ የማስታወቂያ አገልግሎቶችን ብቻ ለማዘዝ ተስማምተዋል።\n2. የተከለከሉ ተግባራት: የውሸት ተከታዮች፣ ላይኮች፣ እይታዎች፣ ስፓም፣ የማንነት ስርቆት ወይም የተጭበረበረ የባንክ መለያ መጠቀም በጥብቅ የተከለከለ ሲሆን መለያውን ወዲያውኑ ያሳግዳል።\n3. ስረዛ: ትዕዛዝ "ተጠይቋል" (Requested) ደረጃ ላይ እያለ ስራ ከመጀመሩ በፊት ብቻ ሰርዘው ሙሉ ገንዘብዎን ወደ ዋሌት መመለስ ይችላሉ።\n4. የደህንነት መመሪያ: የግል የማህበራዊ ሚዲያ የይለፍ ቃሎችዎን በፍጹም አይላኩ፤ ፋይሎችን በክላውድ ሊንክ ወይም በኦፊሴላዊ ፓርትነር መዳረሻ ብቻ ያጋሩ።`,
  termsVersion: 1,
  privacyEn: `1. Data We Collect: We collect your name, email address, Ethiopian phone number, referral links, order briefs, support messages, and Telebirr/CBE deposit references.\n2. Why We Collect It: To authenticate your account, verify manual wallet deposits against bank statements, fulfill creative orders, and prevent duplicate reference fraud.\n3. Who Sees It: Your profile, orders, and tickets are visible strictly to you and authorized BOOSTORA staff/admins assigned to support, operations, or finance roles. We never sell user data.\n4. Retention & Deletion: Financial ledger entries and audit records are immutable for accounting and fraud-prevention compliance. You may request account deletion/anonymization anytime from Profile Settings.`,
  privacyAm: `1. የምንሰበስባቸው መረጃዎች: ስምዎን፣ ኢሜይልዎን፣ የኢትዮጵያ ስልክ ቁጥርዎን፣ የትዕዛዝ ዝርዝሮችን፣ የድጋፍ መልዕክቶችን እና የTelebirr/CBE የክፍያ መለያዎችን እንሰበስባለን።\n2. ዓላማ: መለያዎን ለማረጋገጥ፣ የባንክ ክፍያዎችን ከመግለጫ ጋር አመሳክሮ ዋሌት ለመሙላት እና ትዕዛዞችን ለማስረከብ ይውላሉ።\n3. መረጃውን የሚያዩት: የግል መረጃዎ ለእርስዎ እና ሥራውን ለማስፈጸም ለተፈቀደላቸው የBOOSTORA አስተዳዳሪዎች ብቻ ይታያል። መረጃ ለሦስተኛ ወገን አይሸጥም።\n4. ማቆያ እና ስረዛ: የሂሳብ እና የኦዲት መዛግብት ለፋይናንስ ታማኝነት ሲባል አይሰረዙም፤ ነገር ግን ከፕሮፋይል ገጽዎ ላይ የመለያ ስረዛ ጥያቄ በማንኛውም ጊዜ ማቅረብ ይችላሉ።`,
  privacyVersion: 1,
  refundEn: `1. Wallet Cancellation Before Work Starts: Orders in "Requested" status can be cancelled by you anytime for a 100% instant refund to your BOOSTORA ETB wallet.\n2. Operations Rejection: If our operations team cannot fulfill an order due to feasibility or brief conflicts prior to completion, the full amount is automatically refunded to your wallet.\n3. Partial / Full Refunds After Acceptance: Once production starts ("Accepted" or "In Progress") or completes, refund requests are reviewed via Support Ticket and processed by a Finance Admin.\n4. Wallet Deposits: Verified wallet top-ups are non-transferable credit for BOOSTORA services; erroneous duplicate bank transfers verified on bank statements can be escalated through Support.`,
  refundAm: `1. ስራ ከመጀመሩ በፊት ስረዛ: ትዕዛዝ "ተጠይቋል" ሁኔታ ላይ እያለ በራስዎ ከሰረዙት 100% ክፍያው ወዲያውኑ ወደ ዋሌትዎ ይመለሳል።\n2. በኦፕሬሽን ውድቅ የተደረጉ: ትዕዛዙ በቴክኒክ ወይም በመመሪያ ምክንያት ሊሰራ ካልቻለ ሙሉ ገንዘቡ ወደ ዋሌትዎ ይመለሳል።\n3. ስራ ከተጀመረ በኋላ: ትዕዛዝ "ተቀባይነት አግኝቷል" ወይም "በሂደት ላይ" ከሆነ የድጋፍ ቲኬት በመክፈት በፋይናንስ አስተዳዳሪ ግምገማ ሙሉ ወይም ከፊል ተመላሽ ማግኘት ይችላሉ።`,
  paymentPolicyEn: `1. Accepted Methods: BOOSTORA accepts manual Ethiopian Birr (ETB) transfers via Telebirr and Commercial Bank of Ethiopia (CBE).\n2. Manual Verification: Official Telebirr and CBE merchant APIs are not connected for automatic credit. Every submitted transaction reference is manually matched against our real bank statement by a Finance Admin before crediting your wallet.\n3. Reference Uniqueness: Submitting duplicate, edited, or fraudulent transaction references triggers automatic rejection and potential account suspension.`,
  paymentPolicyAm: `1. ተቀባይነት ያላቸው መንገዶች: BOOSTORA በTelebirr እና በኢትዮጵያ ንግድ ባንክ (CBE) የሚደረጉ የኢትዮጵያ ብር ክፍያዎችን ይቀበላል።\n2. በሰው የሚረጋገጥ ክፍያ: የላኩት የክፍያ መለያ ቁጥር በፋይናንስ አስተዳዳሪ ከእውነተኛው የባንክ መግለጫ ጋር ከተመሳከረ በኋላ ወደ ዋሌትዎ ይገባል።\n3. የተባዛ መለያ: አንድን የክፍያ መለያ ደጋግሞ መላክ ወይም የተጭበረበረ ደረሰኝ ማቅረብ መለያን ያሳግዳል።`,
  disclaimerEn: `Independent Service Platform: BOOSTORA is an independent creative and technical agency marketplace. BOOSTORA is NOT affiliated with, endorsed by, or sponsored by TikTok, Telegram, Instagram, Meta, YouTube, Google, X (Twitter), Snapchat, Spotify, Pinterest, or Discord.\n\nNo Guaranteed Engagement Outcomes: All services sold on BOOSTORA represent genuine design, editing, campaign setup, and technical work deliverables. We do NOT sell fake followers, likes, views, or comments, and we make no guaranteed projections of follower counts, virality, or revenue outcomes.`,
  disclaimerAm: `ነጻ የአገልግሎት መድረክ: BOOSTORA ከTikTok፣ Telegram፣ Instagram፣ Meta፣ YouTube፣ Google፣ X፣ Snapchat፣ Spotify፣ Pinterest ወይም Discord ጋር ምንም ዓይነት ኦፊሴላዊ ግንኙነት ወይም ሽርክና የለውም።\n\nያለ ዋስትና ማስታወቂያ: በBOOSTORA የሚሸጡ ሁሉም አገልግሎቶች እውነተኛ የዲዛይን፣ የኤዲቲንግ እና የማዋቀር ሥራዎች ናቸው። የውሸት ተከታዮች፣ ላይኮች ወይም እይታዎች አንሸጥም፤ እንዲሁም የተወሰነ የተከታይ ቁጥር ወይም የገቢ ውጤት ዋስትና አንሰጥም።`,
  faqEn: `1. What services does BOOSTORA provide?\nBOOSTORA connects Ethiopian creators and businesses with vetted creative, video editing, official ad setup, page management, and community bot specialists.\n\n2. Do you sell followers, likes, or views?\nNo. Selling fake engagement violates platform rules and our core policy. All services are authentic creative or technical deliverables.\n\n3. How do Telebirr and CBE deposits work?\nTransfer to the official account shown in the Wallet page, enter your transaction reference, and a Finance Admin manually verifies it against the bank statement before crediting your wallet.`,
  faqAm: `1. BOOSTORA ምን አይነት አገልግሎቶችን ይሰጣል?\nBOOSTORA ለኢትዮጵያ ፈጣሪዎች እና ንግዶች የይዘት ዲዛይን፣ ቪዲዮ ኤዲቲንግ፣ ሕጋዊ የማስታወቂያ ማዋቀር፣ የገጽ አስተዳደር እና የቦት አገልግሎቶችን ያቀርባል።\n\n2. የውሸት ተከታዮች ወይም ላይኮች ትሸጣላችሁ?\nበፍጹም አንሸጥም። ሁሉም አገልግሎቶች እውነተኛ የፈጠራና የቴክኒክ ሥራዎች ናቸው።\n\n3. የTelebirr እና የCBE ተቀማጭ እንዴት ይሰራል?\nበዋሌት ገጽ ላይ ወደሚታየው ሂሳብ ገንዘብ ካስተላለፉ በኋላ የግብይት መለያ ቁጥርዎን ያስገቡ፤ የፋይናንስ አስተዳዳሪ ከባንክ መግለጫ ጋር አመሳክሮ ያጸድቀዋል።`,
  contactEn: `Need help with an order, wallet deposit verification, or business inquiry? Reach our team using the verified support channels below or open an in-app support ticket for tracked assistance.`,
  contactAm: `ስለ ትዕዛዝ፣ ስለ ዋሌት ክፍያ ማረጋገጫ ወይም ስለ ንግድ ጥያቄ እገዛ ይፈልጋሉ? ከታች ባሉት የድጋፍ አድራሻዎች ያግኙን ወይም በመተግበሪያው ውስጥ የድጋፍ ቲኬት ይክፈቱ።`,
  contactEmail: 'yonigedamu92@gmail.com',
  contactPhone: '',
  contactTelegram: '@boostora_support',
  legalBusinessName: '',
  legalLicenseNumber: '',
  legalTin: '',
  legalAddress: '',
};

