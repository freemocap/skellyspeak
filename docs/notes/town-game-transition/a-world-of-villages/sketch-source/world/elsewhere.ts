import type { Place } from './model'
/** Throwaway: places to come down at in the rest of the world, so that the globe has somewhere to go. Real towns, rather small
 * than famous. Where they are and what they are known for is from memory, and nobody from there has read it. */
const LIST = `
barichara;Barichara;6.64;-73.22;streets of yellow stone;a stonemason with yellow shoes;yellow stone
cuetzalan;Cuetzalan;20.02;-97.52;fog and coffee;somebody looking for the square, in the fog;coffee
otavalo;Otavalo;.23;-78.26;striped blankets;a weaver who dreams in stripes;a blanket
taquile;Taquile;-15.77;-69.68;knitting while walking;a knitter who has walked into a wall;a hat
albarracin;Albarracín;40.41;-1.44;houses the color of the rock;somebody who cannot find the right house;red plaster
cadaques;Cadaqués;42.29;3.28;anchovies;a fisher who counts anchovies one by one;anchovies
atacama;San Pedro de Atacama;-22.91;-68.2;the clearest stars;a star counter at number nine thousand;a star with your name
purmamarca;Purmamarca;-23.75;-65.5;a hill in seven colors;somebody who has painted it six times;red earth
castro;Castro;-42.48;-73.76;houses on legs;somebody whose boat is parked under the kitchen;a rowing boat
chefchaouen;Chefchaouen;35.17;-5.27;walls painted blue;a painter who has run out of blue;blue paint
essaouira;Essaouira;31.51;-9.77;wind;somebody holding on to a hat;a kite
matmata;Matmata;33.54;9.97;houses dug into the ground;somebody who sweeps the roof by sweeping the street;a cool room
ghadames;Ghadames;30.13;9.5;streets with a roof over them;a lamp lighter who works at noon;shade
siwa;Siwa;29.2;25.52;dates, and houses built of salt;a builder who is afraid of rain;dates
jbeil;Jbeil;34.12;35.65;a very old harbor;a fisher whose cat owns the boat;fish
madaba;Madaba;31.72;35.79;floors made of little stones;somebody with one stone missing;a picture of stone
nablus;Nablus;32.22;35.26;soap made of olive oil;a soap maker who builds towers of soap;soap
nizwa;Nizwa;22.93;57.53;a market for goats;a goat with an opinion, and its owner;a small bell
shibam;Shibam;15.93;48.63;tall houses made of mud;somebody on the eighth floor who forgot the keys;honey
suakin;Suakin;19.1;37.33;houses made of coral;a boatman who talks to pelicans;a ride along the coast
tobermory;Tobermory;56.62;-6.07;a harbor in every color;somebody painting a house to match a boat;paint
lunenburg;Lunenburg;44.38;-64.31;wooden ships;a ship builder who gets seasick;planks
dingle;Dingle;52.14;-10.27;music in the hardware shop;a shopkeeper who sells nails and plays the fiddle;a tune
portantonio;Port Antonio;18.18;-76.45;bamboo rafts;somebody steering a raft while standing up;a raft
cooberpedy;Coober Pedy;-29.01;134.75;houses under the ground;somebody who digs a new room whenever a guest comes;a green stone
marfa;Marfa;30.31;-104.02;lights that nobody can explain;somebody with an explanation;another explanation
roussillon;Roussillon;43.9;5.29;red and yellow earth;a painter who digs instead of buying;ocher
gruyeres;Gruyères;46.58;7.08;cheese as large as wheels;somebody chasing a cheese downhill;cheese
tadoussac;Tadoussac;48.14;-69.71;whales;somebody who says that there was one just now;a look at a whale
saintlouis;Saint-Louis;16.02;-16.5;music by the river;a trumpet player who wakes the pelicans;music
cilaos;Cilaos;-21.14;55.47;lentils and lace;a lace maker who eats lentils on Mondays;lentils
paraty;Paraty;-23.22;-44.71;streets that the sea washes;somebody rowing to the bakery;a pair of boots
obidos;Óbidos;39.36;-9.16;a wall to walk on, all around;somebody on the ninth time around;a view
burano;Burano;45.49;12.42;houses in loud colors;a lace maker with very good eyes;lace
alberobello;Alberobello;40.78;17.24;pointed stone roofs;a roofer who uses no mortar;a stone hat
quedlinburg;Quedlinburg;51.79;11.15;crooked houses;a carpenter with a crooked ruler;a door that nearly fits
symi;Symi;36.62;27.84;sponges;a diver who can hold a breath for a long time, and does;a sponge
goreme;Göreme;38.64;34.83;houses inside of rocks;somebody whose basement has a basement;a cave of your own
masuleh;Masuleh;37.16;48.99;roofs that are the next street;somebody who hears everybody walking overhead;warm socks
karimabad;Karimabad;36.32;74.67;apricots;somebody drying apricots on every roof;apricots
mawsynram;Mawsynram;25.3;91.58;rain;somebody who has seen the sun, once;an umbrella made of leaves
hampi;Hampi;15.34;76.46;boulders that do not fall;somebody who stands under them all the same;bananas
alappuzha;Alappuzha;9.5;76.34;boats with houses on them;a captain who has hit the kitchen;a night on the water
srimangal;Srimangal;24.31;91.73;tea in seven layers;a tea maker who never says how;tea in seven layers
inle;Inle;20.55;96.91;rowing with one leg;a fisher standing on the other;a ride to the floating gardens
kampot;Kampot;10.61;104.18;pepper;a pepper farmer who sneezes;pepper
hoian;Hội An;15.88;108.33;lanterns;a lantern maker who is afraid of the dark;a lantern
jingdezhen;Jingdezhen;29.27;117.18;porcelain;a potter surrounded by cups with one flaw each;a cup
dunhuang;Dunhuang;40.14;94.66;dunes that sing;somebody who sings back;a jar of singing sand
fenghuang;Fenghuang;27.95;109.6;houses on stilts;somebody fishing out of the window;a stool by the river
shirakawa;Shirakawa;36.26;136.91;roofs as steep as mountains;a roofer who slides down to lunch;straw boots
aogashima;Aogashima;32.46;139.77;a village inside of a volcano;somebody cooking an egg on the ground;an egg
jeonju;Jeonju;35.82;127.15;paper;a paper maker who writes on everything but paper;paper
khatgal;Khatgal;50.44;100.16;a lake to drive on in winter;somebody waiting for winter;a sled
suzdal;Suzdal;56.42;40.45;cucumbers;somebody with forty jars and no lid;pickles
kochkor;Kochkor;42.21;75.76;carpets made of felt;somebody rolling a carpet with both feet;a carpet
mestia;Mestia;43.05;42.73;a tower for every family;somebody on top of the wrong tower;cheese bread
zalipie;Zalipie;50.23;20.85;flowers painted on everything;a painter who has started on the dog;a painted bucket
kosiv;Kosiv;48.31;25.09;green and yellow plates;a potter who talks to the kiln;a plate
inari;Inari;68.91;27.03;lights in the winter sky;somebody with a reindeer that will not look up;warm mittens
husavik;Húsavík;66.04;-17.34;whales, and wool;a knitter who measures whales;a sweater
reine;Reine;67.93;13.09;fish drying in the wind;somebody who no longer smells it;dried fish
lamu;Lamu;-2.27;40.9;donkeys;a donkey that knows the way, and a rider who does not;a ride through the alleys
harar;Harar;9.31;42.13;coffee, and very many alleys;somebody who went out for bread on Tuesday;coffee
osogbo;Osogbo;7.77;4.56;patterns in blue cloth;somebody drawing with a feather;blue cloth
bonwire;Bonwire;6.78;-1.47;cloth woven in strips;a weaver who has woven a story and lost the end;woven cloth
ambositra;Ambositra;-20.53;47.25;boxes without a visible lid;a carver who has locked a sandwich in one;a box
chinchero;Chinchero;-13.39;-72.05;colors made of plants;a dyer who tastes every color;red wool
itaugua;Itauguá;-25.39;-57.35;lace like spider webs;a lace maker who is friends with a spider;lace
rotorua;Rotorua;-38.14;176.25;ground that boils;somebody cooking lunch in the garden;a warm stone
hangaroa;Hanga Roa;-27.15;-109.43;stone faces that look inland;somebody who says good morning to every one of them;a story about each of them
ilulissat;Ilulissat;69.22;-51.1;icebergs;somebody who gives every one of them a name;an iceberg with your name
kinngait;Kinngait;64.23;-76.54;owls printed on paper;a printer with an owl on one shoulder;an owl on paper
lasem;Lasem;-6.69;111.45;red cloth drawn with wax;somebody with wax on every finger;red cloth
banaue;Banaue;16.92;121.06;stairs made of rice fields;somebody who left a hat at the top;rice
goroka;Goroka;-6.08;145.39;coffee;somebody who has roasted enough for the whole valley;coffee beans
`
export const ELSEWHERE: Place[] = LIST.trim().split('\n').map(line => { const [id, name, lat, lon, known, who, gives] = line.split(';'); return { id, name, lat: Number(lat), lon: Number(lon), village: true, icon: null, known, who, gives, landing: true } })
