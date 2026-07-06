/**
 * Maps transition names to FFmpeg xfade types.
 * 
 * @param {string} transition - The transition type (fade, crossfade, dissolve, cut, push)
 * @returns {string} The FFmpeg xfade transition name
 */
function getTransitionEffect(transition) {
    if (!transition) return 'fade';
    
    const lower = transition.toLowerCase();
    
    switch (lower) {
        case 'crossfade':
        case 'dissolve':
            return 'fade'; // xfade's basic dissolve is 'fade'
        case 'push':
            return 'slideleft';
        case 'fade':
            return 'fade';
        case 'cut':
            return 'cut'; // 'cut' isn't an xfade natively, we handle this differently if needed
        default:
            return 'fade';
    }
}

module.exports = {
    getTransitionEffect
};
