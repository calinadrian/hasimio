import type {CollectionSeekCrest} from './collection-seek';
import xmen from './seek-marker-assets/xmen.svg';
import spider from './seek-marker-assets/spider.svg';
import stormtrooper from './seek-marker-assets/stormtrooper-reference.png';
import sauron from './seek-marker-assets/sauron.svg';
import harry from './seek-marker-assets/harry-reference.png';
import batman from './seek-marker-assets/batman.svg';
import fantasticFour from './seek-marker-assets/fantastic-four.svg';
import captainAmerica from './seek-marker-assets/captain-america.svg';
import ironMan from './seek-marker-assets/iron-man.svg';
import punisher from './seek-marker-assets/punisher.svg';
import avengers from './seek-marker-assets/avengers.svg';
import deadpool from './seek-marker-assets/deadpool.svg';
import shield from './seek-marker-assets/shield.svg';

const artwork:Record<CollectionSeekCrest,string>={
  xmen,spider,'star-wars':stormtrooper,bat:batman,lotr:sauron,'harry-potter':harry,
  'fantastic-four':fantasticFour,'captain-america':captainAmerica,'iron-man':ironMan,
  punisher,avengers,deadpool,shield,
};

/** Only approved collection artwork, independent of theme color. The
 * original user-supplied Harry and Stormtrooper art is rendered in a circular
 * mask, not modified. The range input remains the only interactive target. */
export default function CollectionSeekMarker({crest}:{crest:CollectionSeekCrest}){
  return <span className="cinema-seek-crest" data-crest-art={crest} aria-hidden="true"><img src={artwork[crest]} alt="" draggable={false}/></span>;
}