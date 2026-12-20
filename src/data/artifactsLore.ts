export interface ArtifactDef {
  id: string;
  name: string;
  civilization: string;
  era: string;
  roomId: string;
  icon: string;
  perkLabel: string;
  perkKey:
    | "solar_dmg"
    | "dash_boost"
    | "secret_radar"
    | "vitality"
    | "pogo_master"
    | "swift_step"
    | "crit_magnet"
    | "quick_revive"
    | "parry_master"
    | "synergy_amp"
    | "ranged_amp"
    | "stone_regen";
  realFact: string;
  mythLore: string;
}

export interface LoreTabletDef {
  id: string;
  roomId: string;
  title: string;
  civilization: string;
  realFact: string;
  mythLore: string;
}

export const ARTIFACTS: ArtifactDef[] = [
  {
    id: "piedra_sol",
    name: "Piedra del Sol (Aztec Sun Stone)",
    civilization: "Mexica / Aztec Empire",
    era: "c. 1502–1520 CE",
    roomId: "tenoch_plaza",
    icon: "/assets/artifact_piedra_sol.png",
    perkLabel: "+20% Solar & Primary Melee Damage",
    perkKey: "solar_dmg",
    realFact:
      "Carved from a 24-ton block of olivine basalt in Tenochtitlan, the 3.6-meter Sun Stone records the Mexica cosmological eras (the Five Suns) and the 260-day tonalpohualli sacred day signs. Unearthed in Mexico City's Zócalo in 1790, it was likely a horizontal ceremonial gladiatorial stone (temalacatl) rather than a wall calendar.",
    mythLore:
      "Legend says each concentric ring hums with the heartbeat of Tonatiuh, keeping the Fifth Sun in motion so the Tzitzimime star-demons cannot swallow the twilight sky.",
  },
  {
    id: "coyolxauhqui",
    name: "Coyolxauhqui Monolith Disc",
    civilization: "Mexica / Aztec Empire",
    era: "c. 1469 CE",
    roomId: "tenoch_causeway",
    icon: "/assets/artifact_coyolxauhqui.png",
    perkLabel: "+18% Dash Distance & -20% Dash Cooldown",
    perkKey: "dash_boost",
    realFact:
      "Discovered in 1978 by electrical workers beneath Mexico City, this 3.25-meter carved stone disc sat at the foot of the Templo Mayor's southern stair dedicated to Huitzilopochtli. Its discovery launched the modern Templo Mayor archaeological excavation.",
    mythLore:
      "Wearing golden bells upon her cheeks, the lunar warrior Coyolxauhqui governs the silver currents of night wind—granting explorers weightless speed across obsidian ledges.",
  },
  {
    id: "dresden_codex",
    name: "Dresden Codex (Maya Astronomy)",
    civilization: "Postclassic Maya (Yucatán)",
    era: "c. 11th–12th Century CE",
    roomId: "tikal_cenote",
    icon: "/assets/artifact_dresden_codex.png",
    perkLabel: "Reveals Breakable Secret Walls & Hidden Vaults",
    perkKey: "secret_radar",
    realFact:
      "One of only four surviving pre-Columbian Maya screenfold books painted on amate fig-bark paper. Its 39 double-sided leaves contain extraordinarily accurate Venus synodic tables (584 days) and lunar/solar eclipse prediction tables accurate to within a single day over centuries.",
    mythLore:
      "Astronomer-scribes of the cenotes folded hidden pathways of the underworld between its pages; gazing upon its red-and-black numerals exposes masonry illusions.",
  },
  {
    id: "pakal_mask",
    name: "Pakal's Jade Funerary Mask",
    civilization: "Classic Maya (Palenque)",
    era: "683 CE",
    roomId: "tikal_sanctum",
    icon: "/assets/artifact_pakal_mask.png",
    perkLabel: "+30 Max HP & +1 Healing Gourd Charge",
    perkKey: "vitality",
    realFact:
      "Excavated by Alberto Ruz Lhuillier in 1952 inside the Temple of the Inscriptions at Palenque, the mask of King K'inich Janaab Pakal I was assembled from over 200 hand-fitted mosaic pieces of green jadeite with eyes of shell and dark obsidian.",
    mythLore:
      "Carved as an everlasting vessel of royal breath (ik'), the jade mosaic knits shattered bone and restores explorers standing at the threshold of Xibalba.",
  },
  {
    id: "palenque_sun",
    name: "Palenque Tablet of the Sun",
    civilization: "Classic Maya (Palenque)",
    era: "692 CE",
    roomId: "tikal_sanctum",
    icon: "/assets/artifact_palenque_sun.png",
    perkLabel: "+25% Aerial Pogo & Jump-Strike Damage",
    perkKey: "pogo_master",
    realFact:
      "Commissioned by Pakal's son, K'inich Kan Bahlam II, the carved limestone Tablet of the Sun depicts crossed spears and the Jaguar God of the Underworld shield flanked by royal accessions in intricate Maya hieroglyphic script.",
    mythLore:
      "Warriors who strike from above channel the downward plunge of the Jaguar Sun diving beneath the earth each dusk.",
  },
  {
    id: "zimbabwe_bird",
    name: "Great Zimbabwe Soapstone Bird",
    civilization: "Kingdom of Zimbabwe (Shona)",
    era: "c. 1250–1450 CE",
    roomId: "zimbabwe_enclosure",
    icon: "/assets/artifact_zimbabwe_bird.png",
    perkLabel: "+16% Run Speed & Boosted Wall-Jump",
    perkKey: "swift_step",
    realFact:
      "Eight monolithic soapstone birds (Hungwe / bateleur eagle motifs) stood atop meter-tall carved pillars inside Great Zimbabwe's dry-stone enclosures, built without mortar from fitted granite blocks. Today the bird is Zimbabwe's national emblem.",
    mythLore:
      "Messenger between the ancestors and the savanna sky, the stone eagle lends climbers effortless footing along sheer granite ramparts.",
  },
  {
    id: "kush_armlet",
    name: "Queen Amanishakheto's Gold Armlet",
    civilization: "Kingdom of Kush (Meroë)",
    era: "c. 10 BCE – 1 CE",
    roomId: "meroe_chamber",
    icon: "/assets/artifact_kush_armlet.png",
    perkLabel: "+22% Critical Hit Chance & Wide Loot Pull",
    perkKey: "crit_magnet",
    realFact:
      "Uncovered in Pyramid Beg. N 6 at Meroë (modern Sudan), the treasure of Kandake (Queen Regent) Amanishakheto included hinged gold-and-enamel shield rings and armlets showcasing masterful Nubian granulation and cloisonné metalwork.",
    mythLore:
      "Forged in royal Meroitic gold, the Kandake's armlet bends fate toward decisive strikes and draws scattered relics from the desert sands.",
  },
  {
    id: "meroe_ankh",
    name: "Meroë Royal Iron Ankh",
    civilization: "Kingdom of Kush (Meroë)",
    era: "c. 300 BCE – 300 CE",
    roomId: "meroe_vault",
    icon: "/assets/artifact_meroe_ankh.png",
    perkLabel: "2× Faster Co-op Partner Revive & +25% Revive HP",
    perkKey: "quick_revive",
    realFact:
      "Meroë was one of Africa's earliest and largest iron-smelting centers, producing agricultural tools, architectural clamps, and ceremonial insignia while developing its own Meroitic script and steep-sided sandstone royal pyramids.",
    mythLore:
      "Tempered in star-iron beneath the Milky Way, the Ankh tethers two explorers' lifeforces so neither falls alone in the tombs.",
  },
  {
    id: "idia_mask",
    name: "Queen Idia's Benin Ivory Mask",
    civilization: "Benin Empire (Edo)",
    era: "Early 16th Century CE",
    roomId: "benin_plaques",
    icon: "/assets/artifact_idia_mask.png",
    perkLabel: "Wider Parry Window & +35% Parry Counter Damage",
    perkKey: "parry_master",
    realFact:
      "Carved from ivory with iron-inlaid scarification and miniature Portuguese trader and mudfish motifs along its tiara, this hip-pendant mask honors Iyoba (Queen Mother) Idia, whose strategic wisdom helped her son Oba Esigie unify the Benin Empire.",
    mythLore:
      "Iyoba Idia's calm foresight slows the instant before an enemy's blade falls, turning thunderous blows into effortless counters.",
  },
  {
    id: "ife_head",
    name: "Ife Cast-Bronze Royal Head",
    civilization: "Kingdom of Ife (Yoruba)",
    era: "c. 12th–15th Century CE",
    roomId: "benin_citadel",
    icon: "/assets/artifact_ife_head.png",
    perkLabel: "+28% Elemental Synergy Detonation Power",
    perkKey: "synergy_amp",
    realFact:
      "Unearthed at Wunmonije Compound in Ile-Ife (Nigeria) in 1938, these life-sized lost-wax cast copper-alloy heads astonished global art historians with their serene naturalism, fine vertical facial striations, and technical metallurgy.",
    mythLore:
      "Cast when bronze and storm-fire wedded in sacred balance, the Ife likeness amplifies every paired elemental reaction between allies.",
  },
  {
    id: "timbuktu_scroll",
    name: "Timbuktu Sankore Star Manuscript",
    civilization: "Mali & Songhai Empires (Timbuktu)",
    era: "c. 14th–16th Century CE",
    roomId: "timbuktu_vault",
    icon: "/assets/artifact_timbuktu_scroll.png",
    perkLabel: "+25% Ranged / Secondary Damage & Speed",
    perkKey: "ranged_amp",
    realFact:
      "Hundreds of thousands of handwritten manuscripts preserved by Timbuktu families and the Sankore Madrasah cover astronomy, mathematics, medicine, law, and poetry—proving West Africa's thriving medieval scholarly networks.",
    mythLore:
      "Geometric planetary charts traced in saffron ink guide every dart, arrow, and boomerang along razor-true trajectories.",
  },
  {
    id: "lalibela_cross",
    name: "Lalibela Rock-Hewn Processional Cross",
    civilization: "Zagwe Dynasty (Lalibela, Ethiopia)",
    era: "c. 12th–13th Century CE",
    roomId: "timbuktu_vault",
    icon: "/assets/artifact_lalibela_cross.png",
    perkLabel: "+15% Damage Reduction & Stillness HP Regen",
    perkKey: "stone_regen",
    realFact:
      "In highland Ethiopia, eleven monumental churches—including the cruciform Bete Giyorgis—were carved top-down from single living monoliths of red volcanic scoria tuff. Intricate gilded brass processional crosses remain living heritage today.",
    mythLore:
      "Hewn directly from the mountain's living heart, its golden lattice shields bearers and mends wounds whenever they pause to catch their breath.",
  },
];

export const LORE_TABLETS: LoreTabletDef[] = [
  {
    id: "lore_01",
    roomId: "tenoch_plaza",
    title: "The Floating Metropolis of Lake Texcoco",
    civilization: "Aztec (Tenochtitlan)",
    realFact:
      "Founded in 1325 CE on an island in Lake Texcoco, Tenochtitlan grew into one of the world's largest cities (~200,000 residents), linked to the mainland by engineered stone causeways, removable timber bridges, and freshwater aqueducts.",
    mythLore:
      "Where an eagle perched upon a nopal cactus above the lake, the Sun Ley-Gate first ignited, bridging distant continents through stone memory.",
  },
  {
    id: "lore_02",
    roomId: "tenoch_causeway",
    title: "Chinampas & Obsidian Blades",
    civilization: "Aztec (Tenochtitlan)",
    realFact:
      "Mexica engineers anchored willow-framed chinampa agricultural islands in shallow lakebeds, harvesting up to seven crops a year while master knappers flaked volcanic obsidian sharper than surgical steel.",
    mythLore:
      "The Jaguar Wind-Dash relic sleeps where lake mist kisses marigold lanterns—granting swiftness to cross shattered causeways.",
  },
  {
    id: "lore_03",
    roomId: "tenoch_temple",
    title: "Talud-Tablero & The Jaguar Warriors",
    civilization: "Aztec / Teotihuacan",
    realFact:
      "Mesoamerican pyramids used the talud-tablero architectural rhythm—sloped stone aprons crowned by recessed rectangular panels—painted in brilliant lime stucco, ochre, and cinnabar red.",
    mythLore:
      "Ocelotl guardians sworn to Tezcatlipoca patrol the upper stair, testing every traveler with smoking obsidian clubs.",
  },
  {
    id: "lore_04",
    roomId: "tikal_canopy",
    title: "Towers Above the Petén Rainforest",
    civilization: "Classic Maya (Tikal)",
    realFact:
      "Tikal's Temple IV rises nearly 70 meters above the Guatemalan rainforest canopy. Maya engineers harvested rainwater in massive plastered limestone reservoirs to sustain dense urban populations through dry seasons.",
    mythLore:
      "High in the emerald boughs, jade-masked stalkers watch for intruders descending toward the sacred cenote sinkholes.",
  },
  {
    id: "lore_05",
    roomId: "tikal_cenote",
    title: "Portals of the Sacred Cenotes",
    civilization: "Maya",
    realFact:
      "Karst limestone sinkholes called dzonot (cenotes) supplied vital groundwater across the Yucatán and Petén and served as sacred sites where jade, gold, and copal incense offerings were placed.",
    mythLore:
      "Carved serpent rings line the cenote vaults; latch the Obsidian Silk-Grapple onto their bronze-jade loops to soar over bottomless turquoise pools.",
  },
  {
    id: "lore_06",
    roomId: "tikal_sanctum",
    title: "Kukulkan & The Feathered Serpent",
    civilization: "Maya",
    realFact:
      "During the spring and autumn equinoxes at Chichén Itzá, stepped temple shadows align into an undulating serpent descending the northern balustrade—demonstrating architectural astronomy.",
    mythLore:
      "Deep beneath Tikal's canopy coils the Feathered Cenote Guardian, keeper of Pakal's jade breath and the Palenque Sun Tablet.",
  },
  {
    id: "lore_07",
    roomId: "zimbabwe_approach",
    title: "Dzimba dza Mabwe — Houses of Stone",
    civilization: "Great Zimbabwe",
    realFact:
      "Constructed between the 11th and 15th centuries CE, Great Zimbabwe's outer Great Enclosure wall stretches 255 meters long and rises 11 meters high—stacked from hundreds of thousands of split granite blocks without a drop of mortar.",
    mythLore:
      "Follow the chevron frieze carved into the granite rim; it marks the royal passage where golden savanna winds gather.",
  },
  {
    id: "lore_08",
    roomId: "zimbabwe_enclosure",
    title: "The Conical Tower & Indian Ocean Gold",
    civilization: "Great Zimbabwe",
    realFact:
      "Excavations at Great Zimbabwe uncovered Chinese celadon porcelain, Persian faience, and Swahili coastal glass beads alongside locally smelted gold and copper ingots—proving vast trans-oceanic trade.",
    mythLore:
      "Atop the mortarless arches rests a carved soapstone bird whose gaze reveals a secret chamber high above the chasm.",
  },
  {
    id: "lore_09",
    roomId: "zimbabwe_watch",
    title: "Granite Masonry & Savanna Watchtowers",
    civilization: "Great Zimbabwe",
    realFact:
      "Master masons heated granite boulders with fire and cooled them with water to cleave uniform flat slabs, laying curved battered walls that have stood resilient for over 600 years.",
    mythLore:
      "Where the Savanna Watchtower overlooks the northern desert stars, a stairway descends straight into the ancient tombs of Kush.",
  },
  {
    id: "lore_10",
    roomId: "meroe_descent",
    title: "Land of Two Hundred Pyramids",
    civilization: "Kingdom of Kush (Meroë)",
    realFact:
      "Sudan contains more ancient pyramids than Egypt—over 200 steep-angled sandstone pyramids built by Kushite kings and Kandake queens at Nuri, El-Kurru, and Meroë.",
    mythLore:
      "Embers still smolder in Meroë's iron shafts beneath the Milky Way; step lightly past the forge vents.",
  },
  {
    id: "lore_11",
    roomId: "meroe_chamber",
    title: "The Kandake Queens of Kush",
    civilization: "Kingdom of Kush (Meroë)",
    realFact:
      "Powerful Kushite queens titled Kandake—such as Amanirenas, who negotiated favorable peace terms with Augustus's Roman Empire around 21 BCE, and Amanishakheto—ruled independently and led armies.",
    mythLore:
      "The Apedemak Sun-Slam sleeps beside cracked sandstone slabs; dive downward with solar weight to shatter hidden tomb floors.",
  },
  {
    id: "lore_12",
    roomId: "meroe_vault",
    title: "Apedemak, Lion Protector of the Nile",
    civilization: "Kingdom of Kush (Meroë)",
    realFact:
      "Unlike Egyptian deities, Apedemak was an indigenous Kushite lion-headed god of war, victory, and fertility honored at the Lion Temples of Naqa and Musawwarat es-Sufra.",
    mythLore:
      "When two explorers combine elemental blades against the Lion-Colossus, ancient Kushite steel rings like thunder.",
  },
  {
    id: "lore_13",
    roomId: "benin_ramparts",
    title: "The Earthworks of Benin City",
    civilization: "Benin Empire (Edo)",
    realFact:
      "The walls and moats of the Benin Empire (Iya) formed one of the world's largest pre-industrial earthworks, spanning thousands of kilometers across Edo territory with wide tree-lined avenues noted by 16th-century European visitors.",
    mythLore:
      "Tropical storm lightning dances across the red-earth battlements; wait for the yellow telegraph glint before parrying the Bronze Guard.",
  },
  {
    id: "lore_14",
    roomId: "benin_plaques",
    title: "The Palace of Gleaming Bronze Plaques",
    civilization: "Benin Empire (Edo)",
    realFact:
      "Over 900 brass and bronze relief plaques once clad the wooden pillars of the Oba's palace in Benin City, documenting court ceremonies, musicians, warriors, and diplomatic history in astonishing lost-wax detail.",
    mythLore:
      "A hollow cast-bronze plaque hides an alcove dedicated to Queen Mother Idia—strike cracked red masonry to unveil it.",
  },
  {
    id: "lore_15",
    roomId: "benin_citadel",
    title: "Leopard of the House & Shango's Storm",
    civilization: "Benin & Yoruba Kingdoms",
    realFact:
      "In Benin royal iconography, the leopard (ekpen) symbolized the Oba's disciplined sovereignty and courage, cast in monumental bronze aquamaniles and palace reliefs.",
    mythLore:
      "Beyond the Storm-Forged Leopard Warden lies the downward passage into Lalibela's rock-hewn sanctuaries.",
  },
  {
    id: "lore_16",
    roomId: "lalibela_descent",
    title: "Carved Downward Into Living Rock",
    civilization: "Lalibela (Ethiopia)",
    realFact:
      "Instead of stacking stones upward, 12th-century artisans at Lalibela excavated deep trenches into solid red volcanic tuff, chiseling roofs, windows, pillars, and drainage channels from a single unbroken rock bed.",
    mythLore:
      "Descend the crimson monolith shaft with Sun-Slam and Wall-Jump; ancient Aksumite star-lanterns guide the way.",
  },
  {
    id: "lore_17",
    roomId: "timbuktu_vault",
    title: "Sankore & The Libraries of Timbuktu",
    civilization: "Timbuktu (Mali / Songhai)",
    realFact:
      "By the 15th and 16th centuries, Timbuktu's Sankore, Jingereber, and Sidi Yahya centers hosted tens of thousands of students and astronomers copying treatises on optics, planetary motion, and jurisprudence.",
    mythLore:
      "Here Mesoamerican Venus charts and West African star-scrolls converge, illuminating the final gate to the Eclipse Altar.",
  },
  {
    id: "lore_18",
    roomId: "eclipse_altar",
    title: "Convergence of Sun & Stone",
    civilization: "Mesoamerica & Ancient Africa",
    realFact:
      "Separated by an ocean yet united by human ingenuity, ancient Mesoamerican and African civilizations independently perfected monumental stone engineering, astronomical calendars, metallurgy, and urban water systems.",
    mythLore:
      "Defeat the Eclipse Sovereign together to harmonize the Solar Ley-Gates and seal the Codex of Sun & Stone.",
  },
];
