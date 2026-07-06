/**
 * Maps camera motion to FFmpeg zoompan filter strings.
 * 
 * @param {string} motion - The motion type (zoom_in, pan_left, etc.)
 * @param {number} strength - The strength of the motion
 * @param {number} fps - The video FPS
 * @param {number} duration - The total duration in seconds for the output clip
 * @param {number} width - The output width
 * @param {number} height - The output height
 * @returns {string} The FFmpeg filter string for the camera effect
 */
function getCameraEffect(motion, strength, fps, duration, width, height) {
    const totalFrames = Math.ceil(duration * fps);
    
    // Default zoom value (start at 1 unless zooming out)
    let z = '1';
    let x = '0';
    let y = '0';
    
    const baseScale = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`;
    
    // Zoompan requires careful calculation. `zoom` defines the zoom factor per frame.
    // `x` and `y` define the top-left coordinate of the crop window.
    // zoompan calculates x, y, z for each frame. `on` is the current frame number.
    
    switch (motion) {
        case 'zoom_in':
        case 'dolly_in':
            // Zoom from 1 to (1 + strength)
            z = `min(zoom+${strength / totalFrames},1.5)`;
            x = `iw/2-(iw/zoom/2)`;
            y = `ih/2-(ih/zoom/2)`;
            break;
        case 'zoom_out':
        case 'dolly_out':
            // Zoom from (1 + strength) down to 1
            z = `max(1.5-${(1.5 - 1) * strength / totalFrames}*on,1)`;
            x = `iw/2-(iw/zoom/2)`;
            y = `ih/2-(ih/zoom/2)`;
            break;
        case 'pan_left':
            // Start at x=iw-iw/zoom (right), move to 0 (left)
            z = `1+${strength}`; // Need slight zoom to pan
            x = `max(iw-iw/zoom-${(width * strength) / totalFrames}*on,0)`;
            y = `ih/2-(ih/zoom/2)`;
            break;
        case 'pan_right':
            // Start at 0, move right
            z = `1+${strength}`;
            x = `min(${(width * strength) / totalFrames}*on,iw-iw/zoom)`;
            y = `ih/2-(ih/zoom/2)`;
            break;
        case 'pan_up':
            z = `1+${strength}`;
            x = `iw/2-(iw/zoom/2)`;
            y = `max(ih-ih/zoom-${(height * strength) / totalFrames}*on,0)`;
            break;
        case 'pan_down':
            z = `1+${strength}`;
            x = `iw/2-(iw/zoom/2)`;
            y = `min(${(height * strength) / totalFrames}*on,ih-ih/zoom)`;
            break;
        case 'none':
        default:
            return `${baseScale},fps=${fps}`;
    }

    return `${baseScale},zoompan=z='${z}':x='${x}':y='${y}':d=${totalFrames}:s=${width}x${height}:fps=${fps}`;
}

module.exports = {
    getCameraEffect
};
