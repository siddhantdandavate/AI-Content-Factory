import os
from flask import Flask, request, jsonify
from kokoro import KPipeline
import soundfile as sf
import time

app = Flask(__name__)

print("Initializing Kokoro Pipeline...")
# 'a' stands for American English
pipeline = KPipeline(lang_code='a') 

@app.route('/generate-voice', methods=['POST'])
def generate_voice():
    data = request.json
    text = data.get('text', '')
    if not text:
        return jsonify({"success": False, "error": "text is required"}), 400

    voice = data.get('voice', 'af_heart')
    speed = data.get('speed', 1.0)
    
    sample_rate = 24000
    all_audio = []

    try:
        # Generate audio using Kokoro
        generator = pipeline(
            text, voice=voice, 
            speed=speed, split_pattern=r'\n+'
        )
        for i, (gs, ps, audio) in enumerate(generator):
            if audio is not None:
                all_audio.extend(audio.tolist())
                
        if not all_audio:
            raise ValueError("No audio generated")

        # Save to voice.wav in the current directory
        output_filename = "voice.wav"
        output_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), output_filename)
        
        sf.write(output_path, all_audio, sample_rate)
        
        # Calculate duration
        duration = len(all_audio) / sample_rate

        return jsonify({
            "success": True,
            "engine": "Kokoro",
            "voice": voice,
            "duration": round(duration, 2),
            "sampleRate": sample_rate,
            "file": output_path
        })
        
    except Exception as e:
        print(f"Error generating voice: {str(e)}")
        return jsonify({"success": False, "error": str(e)}), 500

if __name__ == '__main__':
    print("Starting Python Voice Server on port 5000...")
    app.run(port=5000, host='0.0.0.0')
