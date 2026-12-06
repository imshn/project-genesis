import type { Citation } from '@genesis/core';

/**
 * Earth's lineages: a reference codex, not a simulation.
 *
 * Everything here is reference data taken from the cited sources (kind "measured" in the
 * provenance scheme: observational data from a cited source). Dates are in millions of years
 * ago (Ma) and are the ranges of the fossils found so far: a species could have lived earlier or
 * later than its oldest and youngest fossils. Who descends from whom is a hypothesis, so every
 * species carries a `relation` that says how it sits in the tree today, and the notes say where
 * scientists disagree. The tree of hominins is a bush, not a ladder: several kinds of human often
 * lived at the same time.
 */

export const LINEAGE_SOURCES = {
  scitable: { id: 'scitable', text: 'Overview of Hominin Evolution. Nature Education Knowledge 3(10):34 (2010)', url: 'https://www.nature.com/scitable/knowledge/library/overview-of-hominin-evolution-89010983' },
  smithsonian: { id: 'smithsonian', text: 'Smithsonian National Museum of Natural History, Human Origins Program: species pages', url: 'https://humanorigins.si.edu/evidence/human-fossils/species' },
  britannica: { id: 'britannica', text: 'Encyclopaedia Britannica: human ancestors', url: 'https://www.britannica.com/list/human-ancestors' },
  hublin2017: { id: 'hublin2017', text: 'Hublin et al. 2017, New fossils from Jebel Irhoud, Morocco and the pan-African origin of Homo sapiens. Nature 546, 289', url: 'https://pubmed.ncbi.nlm.nih.gov/28593953/' },
  villmoare2015: { id: 'villmoare2015', text: 'Villmoare et al. 2015, Early Homo at 2.8 Ma from Ledi-Geraru, Afar, Ethiopia. Science 347, 1352', url: 'https://pure.psu.edu/en/publications/early-homo-at-28-ma-from-ledi-geraru-afar-ethiopia/' },
  dirks2017: { id: 'dirks2017', text: 'Dirks et al. 2017, The age of Homo naledi and associated sediments in the Rising Star Cave. eLife 6, e24231', url: 'https://elifesciences.org/content/6/e24231v1' },
  harmand2015: { id: 'harmand2015', text: 'Harmand et al. 2015, 3.3-million-year-old stone tools from Lomekwi 3, West Turkana, Kenya. Nature 521, 310', url: 'https://www.scientificamerican.com/article/ancient-stone-tools-force-rethinking-of-human-origins/' },
  fu2025: { id: 'fu2025', text: 'Fu et al. 2025, The proteome of the late Middle Pleistocene Harbin individual (Science) and its mitochondrial DNA (Cell)', url: 'https://www.nationalgeographic.com/history/article/controversial-dragon-man-skull-confirmed-to-be-a-denisovan' },
  feng2025: { id: 'feng2025', text: 'Feng et al. 2025, The phylogenetic position of the Yunxian cranium. Science (Natural History Museum press release)', url: 'https://www.nhm.ac.uk/press-office/press-releases/analysis-of-reconstructed-ancient-skull-pushes-back-our-origins-.html' },
  iasi2024: { id: 'iasi2024', text: 'Iasi et al. 2024, Neanderthal ancestry through time. Science (interbreeding about 47,000 years ago)', url: 'https://news.berkeley.edu/2024/12/12/a-new-timeline-for-neanderthal-interbreeding-with-modern-humans/' },
  nhmNeanderthal: { id: 'nhmNeanderthal', text: 'Natural History Museum 2024: Neanderthals and Homo sapiens interbred within the past 50,000 years', url: 'https://www.nhm.ac.uk/discover/news/2024/december/neanderthals-homo-sapiens-interbred-within-past-50000-years.html' },
  nhmErectus: { id: 'nhmErectus', text: 'Natural History Museum: Homo erectus, our ancient ancestor', url: 'https://www.nhm.ac.uk/discover/homo-erectus-our-ancient-ancestor.html' },
  moody2024: { id: 'moody2024', text: 'Moody et al. 2024, The nature of the last universal common ancestor and its impact on the early Earth system. Nature Ecology & Evolution 8, 1654', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11383801/' },
  wilson2021: { id: 'wilson2021', text: 'Wilson Mantilla et al. 2021, Earliest Palaeocene purgatoriids and the initial radiation of stem primates. Royal Society Open Science 8, 210050', url: 'https://pubmed.ncbi.nlm.nih.gov/33972886/' },
  nhmFish: { id: 'nhmFish', text: 'Natural History Museum: prehistoric fish timeline', url: 'https://www.nhm.ac.uk/discover/prehistoric-fish-timeline.html' },
  ucmpVert: { id: 'ucmpVert', text: 'UC Museum of Paleontology: Vertebrates, fossil record', url: 'https://ucmp.berkeley.edu/vertebrates/vertfr.html' },
  smithsonianWhales: { id: 'smithsonianWhales', text: 'Smithsonian Magazine 2025: Before whales took to the sea, these ten species walked on land', url: 'https://www.smithsonianmag.com/science-nature/before-whales-took-to-the-sea-these-ten-species-walked-on-land-180987160/' },
  nhmWhales: { id: 'nhmWhales', text: 'Natural History Museum: when whales walked on four legs', url: 'https://www.nhm.ac.uk/discover/when-whales-walked-on-four-legs.html' },
  amnhHorses: { id: 'amnhHorses', text: 'American Museum of Natural History: Equidae (horse family) evolution', url: 'https://research.amnh.org/paleontology/perissodactyl/evolution/groups/equidae' },
  floridaHorses: { id: 'floridaHorses', text: 'Florida Museum of Natural History: Fossil horses gallery', url: 'https://www.floridamuseum.ufl.edu/fossil-horses/gallery/' },
  nhmBirds: { id: 'nhmBirds', text: 'Natural History Museum: how dinosaurs evolved into birds', url: 'https://www.nhm.ac.uk/discover/how-dinosaurs-evolved-into-birds' },
  nhmArchaeopteryx: { id: 'nhmArchaeopteryx', text: 'Natural History Museum Dino Directory: Archaeopteryx', url: 'https://www.nhm.ac.uk/discover/dino-directory/Archaeopteryx.html' },
  belcher2008: { id: 'belcher2008', text: 'Belcher & McElwain 2008, Limits for combustion in low O2 redefine paleoatmospheric predictions for the Mesozoic. Science 321, 1197', url: 'https://physicstoday.aip.org/news/new-limits-on-prehistoric-oxygen-levels' },
} as const satisfies Record<string, Citation>;

export type LineageSourceId = keyof typeof LINEAGE_SOURCES;

/** How a species sits in the family tree, as currently understood. */
export type Relation =
  /** Widely treated as on, or very close to, the line that leads to the living group. */
  | 'mainline'
  /** A cousin: a branch that died out without living descendants (or left only a little DNA). */
  | 'side-branch'
  /** Its place in the tree is actively debated. */
  | 'debated'
  /** The living end of the line. */
  | 'living';

/** Body shapes the codex draws as silhouettes (no generated art needed). */
export type BodyPlan =
  | 'cell'
  | 'worm'
  | 'fish'
  | 'tetrapod'
  | 'reptile'
  | 'small-mammal'
  | 'primate'
  | 'ape'
  | 'hominin'
  | 'whale'
  | 'horse'
  | 'dinosaur'
  | 'bird';

export interface LineageSpecies {
  readonly id: string;
  readonly name: string;
  /** Nickname or common name, if any. */
  readonly common?: string;
  /** Oldest fossil (or estimate), Ma. */
  readonly fromMa: number;
  /** Youngest fossil, Ma (0 for living). */
  readonly toMa: number;
  readonly where: string;
  readonly relation: Relation;
  readonly plan: BodyPlan;
  /** Hominins only: how upright the body is, 0 (knuckle-walking ape) to 1 (fully striding). */
  readonly upright?: number;
  /** Brain volume range, cm³. */
  readonly brainCc?: readonly [number, number];
  /** Typical standing height (or body length for non-hominins), m. */
  readonly sizeM?: number;
  readonly traits: readonly string[];
  /** Where scientists disagree, or what is still unknown. */
  readonly debate?: string;
  readonly sources: readonly LineageSourceId[];
}

export interface Lineage {
  readonly id: 'long-line' | 'humans' | 'whales' | 'horses' | 'birds';
  readonly title: string;
  readonly blurb: string;
  readonly species: readonly LineageSpecies[];
  /** Firsts along the way that are known from artefacts rather than bones. */
  readonly events?: readonly { readonly ma: number; readonly title: string; readonly detail: string; readonly sources: readonly LineageSourceId[] }[];
}

const HUMANS: Lineage = {
  id: 'humans',
  title: 'The human family',
  blurb:
    'Hominins are the group that includes us and every species closer to us than to chimpanzees. The split from the chimpanzee line was around 7 to 6 million years ago. Since then there were at least twenty kinds of human, many of them alive at the same time. Only one is left.',
  species: [
    { id: 'sahelanthropus', name: 'Sahelanthropus tchadensis', common: 'Toumaï', fromMa: 7, toMa: 6, where: 'Chad', relation: 'debated', plan: 'hominin', upright: 0.35, brainCc: [360, 360], traits: ['Almost complete skull with a massive brow ridge', 'Opening for the spinal cord sits under the skull, a hint of upright posture', 'Smaller canine teeth than apes'], debate: 'Some researchers think it is an ape, not a hominin; a thigh bone from the site is still argued over.', sources: ['scitable', 'smithsonian'] },
    { id: 'orrorin', name: 'Orrorin tugenensis', common: 'Millennium Man', fromMa: 6.1, toMa: 5.7, where: 'Kenya', relation: 'debated', plan: 'hominin', upright: 0.4, traits: ['Known mostly from limb bones', 'The thigh bone suggests walking on two legs', 'Reduced canines'], debate: 'No skull has been found, so its brain size is unknown.', sources: ['scitable', 'smithsonian'] },
    { id: 'ardi-kadabba', name: 'Ardipithecus kadabba', fromMa: 5.8, toMa: 5.2, where: 'Ethiopia', relation: 'debated', plan: 'hominin', upright: 0.42, traits: ['Fragmentary teeth and bones', 'Reduced canines'], sources: ['scitable', 'britannica'] },
    { id: 'ardi-ramidus', name: 'Ardipithecus ramidus', common: 'Ardi', fromMa: 4.5, toMa: 4.3, where: 'Ethiopia', relation: 'debated', plan: 'hominin', upright: 0.5, brainCc: [300, 350], sizeM: 1.2, traits: ['A nearly complete female skeleton ("Ardi", 4.4 million years old)', 'Pelvis built for walking upright', 'Grasping big toe and long arms: still at home in trees'], sources: ['scitable', 'britannica', 'smithsonian'] },
    { id: 'au-anamensis', name: 'Australopithecus anamensis', fromMa: 4.2, toMa: 3.8, where: 'Kenya, Ethiopia', relation: 'mainline', plan: 'hominin', upright: 0.62, brainCc: [365, 370], traits: ['The oldest australopith', 'Shin bone shows weight carried on two legs', 'A 3.8-million-year-old skull was found in 2016'], sources: ['smithsonian'] },
    { id: 'au-afarensis', name: 'Australopithecus afarensis', common: 'Lucy', fromMa: 3.85, toMa: 2.95, where: 'Ethiopia, Kenya, Tanzania', relation: 'mainline', plan: 'hominin', upright: 0.7, brainCc: [385, 550], sizeM: 1.1, traits: ['"Lucy" (3.2 million years old), about 1.1 m tall', 'Fully upright pelvis and legs, big toe in line with the others', 'Footprints left in volcanic ash at Laetoli, 3.66 million years ago', 'Still had long arms and curved fingers for climbing'], sources: ['scitable', 'britannica', 'smithsonian'] },
    { id: 'kenyanthropus', name: 'Kenyanthropus platyops', fromMa: 3.5, toMa: 3.2, where: 'Kenya', relation: 'debated', plan: 'hominin', upright: 0.68, traits: ['Flat face with small molars', 'Lived alongside Lucy\'s species'], debate: 'Possibly a distorted australopith rather than its own genus.', sources: ['smithsonian'] },
    { id: 'au-africanus', name: 'Australopithecus africanus', common: 'Taung child', fromMa: 3.3, toMa: 2.1, where: 'South Africa', relation: 'side-branch', plan: 'hominin', upright: 0.72, brainCc: [420, 500], sizeM: 1.3, traits: ['First australopith ever found (the Taung child, 1924)', 'Fully bipedal pelvis and legs, still a climber'], sources: ['scitable', 'smithsonian'] },
    { id: 'p-aethiopicus', name: 'Paranthropus aethiopicus', common: 'Black Skull', fromMa: 2.7, toMa: 2.3, where: 'Kenya, Ethiopia', relation: 'side-branch', plan: 'hominin', upright: 0.72, brainCc: [410, 410], traits: ['Huge chewing muscles anchored on a bony crest'], sources: ['smithsonian'] },
    { id: 'p-boisei', name: 'Paranthropus boisei', common: 'Nutcracker Man', fromMa: 2.3, toMa: 1.2, where: 'East Africa', relation: 'side-branch', plan: 'hominin', upright: 0.74, brainCc: [500, 550], traits: ['The largest molars of any hominin', 'Lived beside early Homo for a million years'], sources: ['scitable', 'smithsonian'] },
    { id: 'p-robustus', name: 'Paranthropus robustus', fromMa: 1.8, toMa: 1.2, where: 'South Africa', relation: 'side-branch', plan: 'hominin', upright: 0.74, brainCc: [410, 530], traits: ['Robust jaws and teeth for tough plant food'], sources: ['scitable', 'smithsonian'] },
    { id: 'au-sediba', name: 'Australopithecus sediba', fromMa: 1.98, toMa: 1.98, where: 'South Africa', relation: 'debated', plan: 'hominin', upright: 0.74, brainCc: [420, 450], traits: ['A mix of ape-like and human-like features in the hand and pelvis'], sources: ['smithsonian'] },
    { id: 'ledi-geraru', name: 'Homo sp. (Ledi-Geraru jaw)', common: 'Oldest Homo', fromMa: 2.8, toMa: 2.75, where: 'Ethiopia', relation: 'mainline', plan: 'hominin', upright: 0.78, traits: ['The oldest known fossil of our genus, Homo: a lower jaw'], sources: ['villmoare2015'] },
    { id: 'h-habilis', name: 'Homo habilis', common: 'Handy Man', fromMa: 2.4, toMa: 1.4, where: 'East Africa', relation: 'mainline', plan: 'hominin', upright: 0.8, brainCc: [500, 800], sizeM: 1.2, traits: ['Found with butchered animal bones and simple stone tools', 'Brain larger than any australopith'], debate: 'Possibly more than one species; early Homo is a tangle.', sources: ['scitable', 'britannica', 'smithsonian'] },
    { id: 'h-rudolfensis', name: 'Homo rudolfensis', fromMa: 1.9, toMa: 1.8, where: 'Kenya', relation: 'debated', plan: 'hominin', upright: 0.8, brainCc: [750, 775], traits: ['Long flat face and a large braincase'], sources: ['smithsonian'] },
    { id: 'h-erectus', name: 'Homo erectus', common: 'Upright Man', fromMa: 1.89, toMa: 0.11, where: 'Africa, Georgia, China, Java', relation: 'mainline', plan: 'hominin', upright: 1, brainCc: [600, 1100], sizeM: 1.7, traits: ['Human body proportions: long legs, short arms, no climbing adaptations', 'The first hominin to leave Africa (Dmanisi, Georgia, about 1.8 million years ago)', 'Made hand axes; may have used fire', 'Survived in Java until roughly 110,000 years ago'], debate: 'Early African fossils are sometimes split off as Homo ergaster.', sources: ['scitable', 'nhmErectus', 'britannica'] },
    { id: 'h-antecessor', name: 'Homo antecessor', fromMa: 1.2, toMa: 0.8, where: 'Spain', relation: 'side-branch', plan: 'hominin', upright: 1, brainCc: [1000, 1150], traits: ['The oldest well-dated humans in western Europe'], sources: ['smithsonian'] },
    { id: 'yunxian', name: 'Yunxian 2 skull', fromMa: 1.0, toMa: 0.9, where: 'Hubei, China', relation: 'debated', plan: 'hominin', upright: 1, traits: ['A crushed skull rebuilt digitally in 2025', 'Its features place it early on the branch that led to the Denisovans'], debate: 'If right, the lines that led to us, Neanderthals and Denisovans split more than a million years ago, about 400,000 years earlier than thought.', sources: ['feng2025'] },
    { id: 'h-heidelbergensis', name: 'Homo heidelbergensis', fromMa: 0.7, toMa: 0.2, where: 'Africa, Europe', relation: 'debated', plan: 'hominin', upright: 1, brainCc: [1100, 1400], sizeM: 1.75, traits: ['Hunted big game with wooden spears', 'Made Levallois stone tools; controlled fire by at least 400,000 years ago', 'Built shelters'], debate: 'Often named as the ancestor of both Neanderthals and us; many now think it is a catch-all for several groups.', sources: ['scitable', 'britannica'] },
    { id: 'h-naledi', name: 'Homo naledi', fromMa: 0.335, toMa: 0.236, where: 'South Africa (Rising Star Cave)', relation: 'side-branch', plan: 'hominin', upright: 0.95, brainCc: [465, 610], sizeM: 1.45, traits: ['A small brain like an australopith, but hands and feet like ours', 'Lived at the same time as early Homo sapiens', 'Hundreds of bones deep inside a cave system'], debate: 'Whether naledi deliberately buried its dead is strongly debated.', sources: ['dirks2017', 'smithsonian'] },
    { id: 'denisovans', name: 'Denisovans (Homo longi)', common: 'Dragon Man', fromMa: 0.3, toMa: 0.03, where: 'Siberia, Tibet, China, Taiwan', relation: 'side-branch', plan: 'hominin', upright: 1, brainCc: [1420, 1420], traits: ['First known from a finger bone and DNA in Denisova Cave', 'In 2025, proteins and DNA showed the Harbin "Dragon Man" skull (at least 146,000 years old) is a Denisovan', 'Gave Tibetans a gene that helps at high altitude'], debate: 'Whether the species should be called Homo longi is still argued.', sources: ['fu2025', 'britannica'] },
    { id: 'neanderthals', name: 'Homo neanderthalensis', common: 'Neanderthals', fromMa: 0.4, toMa: 0.04, where: 'Europe, western and central Asia', relation: 'side-branch', plan: 'hominin', upright: 1, brainCc: [1200, 1750], sizeM: 1.65, traits: ['Stocky, cold-adapted bodies', 'Made fire, stone and wooden tools and clothing from hides', 'Interbred with Homo sapiens about 47,000 years ago: most people outside Africa carry about 2% Neanderthal DNA', 'Disappeared about 40,000 years ago'], sources: ['scitable', 'britannica', 'iasi2024', 'nhmNeanderthal'] },
    { id: 'h-floresiensis', name: 'Homo floresiensis', common: 'Hobbit', fromMa: 0.1, toMa: 0.06, where: 'Flores, Indonesia', relation: 'side-branch', plan: 'hominin', upright: 0.95, brainCc: [380, 420], sizeM: 1.06, traits: ['About a metre tall, with a brain a third of ours', 'Made stone tools'], debate: 'Whether it descends from Homo erectus or an older, smaller hominin is unknown.', sources: ['britannica', 'smithsonian'] },
    { id: 'h-luzonensis', name: 'Homo luzonensis', fromMa: 0.067, toMa: 0.05, where: 'Luzon, Philippines', relation: 'side-branch', plan: 'hominin', upright: 0.95, traits: ['Known from teeth, finger and toe bones', 'Curved finger bones like an australopith'], sources: ['smithsonian'] },
    { id: 'h-sapiens', name: 'Homo sapiens', common: 'Us', fromMa: 0.315, toMa: 0, where: 'Africa, then everywhere', relation: 'living', plan: 'hominin', upright: 1, brainCc: [1200, 1500], sizeM: 1.7, traits: ['The oldest fossils (Jebel Irhoud, Morocco) are about 315,000 years old', 'Spread out of Africa in waves; the main one about 60,000 to 50,000 years ago', 'Art, ornaments and symbols; farming from about 11,500 years ago', 'The only hominin left'], sources: ['hublin2017', 'scitable', 'smithsonian'] },
  ],
  events: [
    { ma: 3.3, title: 'Oldest stone tools', detail: 'Flaked stones at Lomekwi 3, Kenya: older than any known Homo.', sources: ['harmand2015'] },
    { ma: 2.6, title: 'Oldowan tools', detail: 'Sharp flakes struck from cobbles become common.', sources: ['smithsonian'] },
    { ma: 1.76, title: 'Hand axes', detail: 'Shaped, two-faced tools (Acheulean) appear with Homo erectus.', sources: ['smithsonian'] },
    { ma: 0.4, title: 'Fire as an everyday tool', detail: 'Hearths show regular control of fire by at least 400,000 years ago.', sources: ['scitable'] },
    { ma: 0.047, title: 'Neanderthal and sapiens interbreed', detail: 'A long period of mixing, centred on about 47,000 years ago.', sources: ['iasi2024'] },
  ],
};

const LONG_LINE: Lineage = {
  id: 'long-line',
  title: 'Our long line',
  blurb: 'Every person alive descends from a single cell that lived about 4.2 billion years ago. These are a few stops on the road from that cell to the first primates; each is a relative of our ancestor at that time, not necessarily the ancestor itself.',
  species: [
    { id: 'luca', name: 'LUCA', common: 'Last universal common ancestor', fromMa: 4200, toMa: 4200, where: 'Early Earth, possibly near hydrothermal vents', relation: 'mainline', plan: 'cell', traits: ['The shared ancestor of bacteria, archaea and us', 'Already had an immune system against viruses (CRISPR-like)', 'Lived in an ecosystem of other microbes'], debate: 'The date has wide error bars: about 4.33 to 4.09 billion years ago.', sources: ['moody2024'] },
    { id: 'eukaryote', name: 'First complex cells', common: 'Eukaryotes', fromMa: 1800, toMa: 1800, where: 'Oceans', relation: 'mainline', plan: 'cell', traits: ['A cell swallowed a bacterium that became the mitochondrion', 'Cells with a nucleus: the ancestors of all animals, plants and fungi'], debate: 'Estimates range widely, from about 2.7 to 1.6 billion years ago.', sources: ['ucmpVert'] },
    { id: 'early-animal', name: 'First animals', fromMa: 600, toMa: 540, where: 'Oceans', relation: 'mainline', plan: 'worm', traits: ['Soft-bodied animals of the Ediacaran seas', 'Bodies with a front and a back'], sources: ['ucmpVert'] },
    { id: 'haikouichthys', name: 'Haikouichthys', fromMa: 518, toMa: 518, where: 'Chengjiang, China', relation: 'side-branch', plan: 'fish', sizeM: 0.025, traits: ['One of the first animals with a skull and a backbone-like notochord', 'Jawless, finger-length'], sources: ['nhmFish', 'ucmpVert'] },
    { id: 'tiktaalik', name: 'Tiktaalik roseae', common: 'Fishapod', fromMa: 375, toMa: 375, where: 'Ellesmere Island, Canada', relation: 'side-branch', plan: 'tetrapod', sizeM: 2.7, traits: ['A fish with a neck, lungs and sturdy fins with wrist bones', 'A snapshot of the move from water to land'], sources: ['nhmFish'] },
    { id: 'amniote', name: 'First amniotes', common: 'Hylonomus', fromMa: 312, toMa: 312, where: 'Nova Scotia, Canada', relation: 'side-branch', plan: 'reptile', sizeM: 0.25, traits: ['Eggs with their own water supply free animals from ponds'], sources: ['ucmpVert'] },
    { id: 'synapsid', name: 'Early synapsids', common: 'Mammal-like reptiles', fromMa: 300, toMa: 252, where: 'Worldwide', relation: 'mainline', plan: 'reptile', sizeM: 3, traits: ['One opening behind the eye: the skull plan of mammals', 'Dimetrodon, the sail-back, is a cousin of our line, not a dinosaur'], sources: ['ucmpVert'] },
    { id: 'mammaliaform', name: 'Morganucodon', common: 'Early mammal relative', fromMa: 205, toMa: 190, where: 'Wales, China, North America', relation: 'side-branch', plan: 'small-mammal', sizeM: 0.1, traits: ['Shrew-sized, probably active at night', 'Jaw joint on the way to the mammal ear'], sources: ['ucmpVert'] },
    { id: 'purgatorius', name: 'Purgatorius', common: 'The first primates', fromMa: 65.9, toMa: 63, where: 'Montana, USA', relation: 'mainline', plan: 'primate', sizeM: 0.15, traits: ['Rat-sized tree climbers that ate fruit and insects', 'Appeared within about 100,000 years of the dinosaurs\' extinction'], sources: ['wilson2021'] },
    { id: 'apes', name: 'Early apes', common: 'Proconsul and kin', fromMa: 23, toMa: 17, where: 'East Africa', relation: 'side-branch', plan: 'ape', sizeM: 0.9, traits: ['No tail', 'Lived in forests, walked on all fours along branches'], sources: ['smithsonian'] },
  ],
};

const WHALES: Lineage = {
  id: 'whales',
  title: 'Whales: back to the sea',
  blurb: 'Whales descend from hoofed land mammals. In about 15 million years their ancestors went from wading along shores to living their whole lives at sea.',
  species: [
    { id: 'pakicetus', name: 'Pakicetus', fromMa: 50, toMa: 49, where: 'Pakistan', relation: 'side-branch', plan: 'whale', sizeM: 1, traits: ['A dog-sized land mammal', 'Dense bones acted as ballast for wading', 'Its ear bones are already whale-like'], sources: ['smithsonianWhales', 'nhmWhales'] },
    { id: 'ambulocetus', name: 'Ambulocetus', common: 'Walking whale', fromMa: 48, toMa: 47, where: 'Pakistan', relation: 'side-branch', plan: 'whale', sizeM: 3, traits: ['Otter-like body with big paddle feet', 'Swam by flexing its spine up and down, as whales still do'], sources: ['smithsonianWhales'] },
    { id: 'maiacetus', name: 'Maiacetus', fromMa: 47.5, toMa: 47.5, where: 'Pakistan', relation: 'side-branch', plan: 'whale', sizeM: 2.6, traits: ['Webbed feet and a flexible spine', 'A fossil mother with an unborn baby shows it still gave birth on land'], sources: ['smithsonianWhales'] },
    { id: 'peregocetus', name: 'Peregocetus', fromMa: 42.6, toMa: 42.6, where: 'Peru', relation: 'side-branch', plan: 'whale', sizeM: 4, traits: ['Four legs strong enough to walk, but a good swimmer', 'Reached South America: these early whales crossed oceans'], sources: ['smithsonianWhales'] },
    { id: 'basilosaurus', name: 'Basilosaurus', fromMa: 41, toMa: 34, where: 'Worldwide warm seas', relation: 'side-branch', plan: 'whale', sizeM: 18, traits: ['Fully marine and up to about 18 m long', 'Tiny hind legs that could not carry weight'], sources: ['nhmWhales'] },
    { id: 'modern-whales', name: 'Baleen and toothed whales', fromMa: 34, toMa: 0, where: 'Every ocean', relation: 'living', plan: 'whale', sizeM: 30, traits: ['Baleen whales filter food; toothed whales hunt with sound', 'The blue whale is the largest animal that has ever lived'], sources: ['nhmWhales'] },
  ],
};

const HORSES: Lineage = {
  id: 'horses',
  title: 'Horses: forest to grassland',
  blurb: 'The horse family is a classic case: as forests gave way to grassland, horses grew larger, lost side toes and grew taller, grit-resistant teeth. It was a branching bush, not a straight line.',
  species: [
    { id: 'eohippus', name: 'Eohippus / Protorohippus', common: 'Dawn horse', fromMa: 55, toMa: 45, where: 'North America, Europe', relation: 'mainline', plan: 'horse', sizeM: 0.35, traits: ['Fox-sized forest browser', 'Four toes on the front feet, three on the back'], sources: ['amnhHorses', 'floridaHorses'] },
    { id: 'mesohippus', name: 'Mesohippus', fromMa: 37, toMa: 32, where: 'North America', relation: 'mainline', plan: 'horse', sizeM: 0.6, traits: ['Three toes', 'Low-crowned teeth for leaves'], sources: ['amnhHorses'] },
    { id: 'merychippus', name: 'Merychippus', fromMa: 18, toMa: 12, where: 'North America', relation: 'mainline', plan: 'horse', sizeM: 1, traits: ['First horse adapted to open grassland', 'Tall, complex molars; much smaller side toes'], sources: ['amnhHorses'] },
    { id: 'pliohippus', name: 'Pliohippus', fromMa: 12, toMa: 6, where: 'North America', relation: 'side-branch', plan: 'horse', sizeM: 1.25, traits: ['Nearly one-toed'], sources: ['floridaHorses'] },
    { id: 'equus', name: 'Equus', common: 'Horses, zebras, donkeys', fromMa: 4, toMa: 0, where: 'Worldwide', relation: 'living', plan: 'horse', sizeM: 1.6, traits: ['One toe, a hoof', 'Died out in the Americas at the end of the last ice age and returned with people'], sources: ['amnhHorses', 'floridaHorses'] },
  ],
};

const BIRDS: Lineage = {
  id: 'birds',
  title: 'Birds: the dinosaurs that flew',
  blurb: 'Birds are living dinosaurs. Feathers came first, for warmth and display; flight came later. When an asteroid ended the age of dinosaurs 66 million years ago, only some birds survived.',
  species: [
    { id: 'theropods', name: 'Feathered theropods', common: 'Raptor relatives', fromMa: 170, toMa: 66, where: 'Worldwide', relation: 'side-branch', plan: 'dinosaur', sizeM: 2, traits: ['Hollow bones, wishbones and feathers', 'Brooded eggs in nests like birds'], sources: ['nhmBirds'] },
    { id: 'archaeopteryx', name: 'Archaeopteryx', fromMa: 150, toMa: 150, where: 'Germany', relation: 'side-branch', plan: 'bird', sizeM: 0.5, traits: ['Feathered wings, but teeth, clawed fingers and a bony tail', 'Could probably fly in short bursts'], sources: ['nhmArchaeopteryx', 'nhmBirds'] },
    { id: 'confuciusornis', name: 'Confuciusornis', fromMa: 125, toMa: 120, where: 'China', relation: 'side-branch', plan: 'bird', sizeM: 0.3, traits: ['The first known toothless beak'], sources: ['nhmBirds'] },
    { id: 'ichthyornis', name: 'Ichthyornis', fromMa: 95, toMa: 83, where: 'North America', relation: 'side-branch', plan: 'bird', sizeM: 0.3, traits: ['A seabird with teeth and a modern-looking wing'], sources: ['nhmBirds'] },
    { id: 'modern-birds', name: 'Modern birds', fromMa: 70, toMa: 0, where: 'Everywhere', relation: 'living', plan: 'bird', sizeM: 0.3, traits: ['About 11,000 living species', 'The only dinosaurs left'], sources: ['nhmBirds'] },
  ],
};

export const LINEAGES: readonly Lineage[] = [HUMANS, LONG_LINE, WHALES, HORSES, BIRDS];

export const lineage = (id: Lineage['id']) => LINEAGES.find((l) => l.id === id)!;

/** Species of a lineage alive at `ma` million years ago. */
export function aliveAt(l: Lineage, ma: number): LineageSpecies[] {
  return l.species.filter((s) => s.fromMa >= ma && s.toMa <= ma);
}

/** Earth's age, Myr (established, radiometric dating of meteorites). */
export const EARTH_AGE_MYR = 4540;

/**
 * Where `ma` falls on a "cosmic calendar" that squeezes Earth's whole history into one year.
 * Returns the day of the year (1–365) and the time of day, as text.
 */
export function earthCalendar(ma: number): { day: number; month: string; time: string } {
  const frac = 1 - ma / EARTH_AGE_MYR;
  const seconds = frac * 365 * 86400;
  const day = Math.min(365, Math.floor(seconds / 86400) + 1);
  const months = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  let d = day;
  let m = 0;
  while (d > months[m]) d -= months[m++];
  const sod = seconds - (day - 1) * 86400;
  const hh = Math.floor(sod / 3600);
  const mm = Math.floor((sod % 3600) / 60);
  const ss = Math.floor(sod % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return { day, month: `${names[m]} ${d}`, time: `${pad(hh)}:${pad(mm)}:${pad(ss)}` };
}
