/**
 * Censor Editor - the anime pair: the detector that leaves out the least, offered where a detection starts.
 * Asked once on a computer; whoever says no keeps the detector that is there and finds the pair in the Model Center.
 * A question closed without an answer comes back when the page is opened anew.
 */
const ANIME_PAIR_ANSWER_KEY = 'sd-censor-anime-pair';
const ANIME_PAIR_SIZE = '~106 MB';
// Whoever waits for the answer waits for the same one: a set asks for many pictures at once.
let animePairOffer = null;
// A download that failed or a question nobody answered: not again before the page is opened anew.
let isAnimePairLeft = false;

/** 'yes', 'no' or 'later'. */
function askForAnimePair() {
    return new Promise((resolve) => {
        window.App.showConfirm(
            censorT('censor.animePairTitle', null, 'Get the detector that misses less?'),
            censorT('censor.animePairQuestion', { size: ANIME_PAIR_SIZE.slice(1) },
                'In anime pictures it finds many parts that the model in use overlooks. It is a one-time download of about {size}; after that it is used by itself.'),
            () => resolve('yes'),
            () => resolve('no'),
            { tone: 'primary', okKey: 'answer.download', onDismiss: () => resolve('later') }
        );
    });
}

async function bringAnimePair(isWanted) {
    const status = await loadCensorModelStatus();
    if (!status) return false;
    if (status.has_anime_pair) return true;
    if (!isWanted) {
        if (isAnimePairLeft || localStorage.getItem(ANIME_PAIR_ANSWER_KEY) === 'no') return false;
        const answer = await askForAnimePair();
        if (answer === 'no') localStorage.setItem(ANIME_PAIR_ANSWER_KEY, 'no');
        isAnimePairLeft = answer === 'later';
        if (answer !== 'yes') return false;
    }
    const answer = await window.ensureFeatureModel('censor-anime', {
        label: censorT('models.name.censorAnime', null, 'Anime Censor + Face Guard'),
        sizeHint: ANIME_PAIR_SIZE,
        confirmBytes: 0,
    });
    isAnimePairLeft = !answer.ok;
    if (!answer.ok) return false;
    CensorState.backendModelStatus = null;
    return Boolean((await loadCensorModelStatus())?.has_anime_pair);
}

/** Once, as soon as the page hears that the pair is here: a model remembered from before gives way to it. What is picked afterwards stays. */
function useAnimePairFromNowOn() {
    if (localStorage.getItem(ANIME_PAIR_ANSWER_KEY) === 'here') return;
    localStorage.setItem(ANIME_PAIR_ANSWER_KEY, 'here');
    if (CensorState.modelPath) setPreferredLegacyModelPath('');
}

/** Whether the pair is on this computer, after offering it; `isWanted` = somebody pressed "download" already. */
function offerAnimePair({ isWanted = false } = {}) {
    if (!animePairOffer) {
        animePairOffer = bringAnimePair(isWanted).finally(() => { animePairOffer = null; });
    }
    return animePairOffer;
}

/** The offer, unless somebody chose a model of their own or lets SAM3 look for words. */
async function offerAnimePairForDetection() {
    const typedPath = String(document.getElementById('censor-model-path')?.value || '').trim();
    const chosen = getSelectedLegacyModelRecord();
    if (typedPath || (chosen && !chosen.recommended_for_censor)) return;
    if (document.getElementById('censor-model-type')?.value === 'sam3') return;
    await offerAnimePair();
}

window.offerAnimePair = offerAnimePair;
window.offerAnimePairForDetection = offerAnimePairForDetection;
