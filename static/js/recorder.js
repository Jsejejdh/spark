(() => {
  const byId = (id) => document.getElementById(id);
  const preview = byId('preview');
  const placeholder = byId('placeholder');
  const startCamera = byId('startCamera');
  const startRecord = byId('startRecord');
  const stopRecord = byId('stopRecord');
  const retakeRecord = byId('retakeRecord');
  const saveRecord = byId('saveRecord');
  let recordedFile = null;
  const statusText = byId('recordStatus');
  const recIndicator = byId('recIndicator');
  const studioState = byId('studioState');
  const uploadInput = byId('videoUpload');
  const form = byId('resumeForm');
  const roleSelect = byId('target_role');
  const customRoleWrap = byId('customRoleWrap');
  const customRole = byId('customRole');
  const guidanceMode = byId('guidanceMode');
  const modeCards = [...document.querySelectorAll('.mode-card')];
  const roadmap = byId('continuousRoadmap');
  const roadmapItems = byId('roadmapItems');
  const guidedControls = byId('guidedControls');
  const continuousControls = byId('continuousControls');
  // LIVE POSTURE COACH
const postureFeedback = byId('postureFeedback');
const postureFeedbackTitle = byId('postureFeedbackTitle');
const postureFeedbackText = byId('postureFeedbackText');
const postureFeedbackIcon = byId('postureFeedbackIcon');
const postureStatus = byId('postureStatus');

let poseLandmarker = null;
let postureAnimationId = null;

// LIVE EYE CONTACT COACH
const eyeContactFeedback = byId('eyeContactFeedback');
const eyeContactTitle = byId('eyeContactTitle');
const eyeContactText = byId('eyeContactText');
const eyeContactIcon = byId('eyeContactIcon');
const eyeContactStatus = byId('eyeContactStatus');

let faceLandmarker = null;
let eyeContactAnimationId = null;
const multiplePeopleFeedback = byId('multiplePeopleFeedback');
const multiplePeopleTitle = byId('multiplePeopleTitle');
const multiplePeopleText = byId('multiplePeopleText');
const multiplePeopleStatus = byId('multiplePeopleStatus');
const multiPersonOverlay = byId('multiPersonOverlay');
let multiplePeopleSince = 0;
let singlePersonSince = 0;
let multiplePeopleWarningActive = false;
const MULTIPLE_PEOPLE_CONFIRM_MS = 1100;
const SINGLE_PERSON_CLEAR_MS = 900;

function updateMultiplePeopleFeedback(title, message, type = 'good', status = 'CLEAR') {
    if (!multiplePeopleFeedback) return;
    multiplePeopleFeedback.className = `compact-coach-item ${type}`;
    multiplePeopleTitle.textContent = title;
    multiplePeopleText.textContent = message;
    multiplePeopleStatus.textContent = status;
    if (multiPersonOverlay) multiPersonOverlay.hidden = type !== 'error';
}

function monitorFaceCount(faceCount, timestamp) {
    if (faceCount > 1) {
        singlePersonSince = 0;
        if (!multiplePeopleSince) multiplePeopleSince = timestamp;
        if (!multiplePeopleWarningActive && timestamp - multiplePeopleSince >= MULTIPLE_PEOPLE_CONFIRM_MS) {
            multiplePeopleWarningActive = true;
        }
        if (multiplePeopleWarningActive) {
            updateMultiplePeopleFeedback(
                `${faceCount} people detected`,
                'Please ensure only you are visible in the video frame.',
                'error',
                'MULTIPLE PEOPLE'
            );
        } else {
            updateMultiplePeopleFeedback('Checking frame…', 'Ensure only you are visible in the frame.', 'warning', 'CHECKING');
        }
    } else if (faceCount === 1) {
        multiplePeopleSince = 0;
        if (!singlePersonSince) singlePersonSince = timestamp;
        if (multiplePeopleWarningActive && timestamp - singlePersonSince >= SINGLE_PERSON_CLEAR_MS) {
            multiplePeopleWarningActive = false;
        }
        if (multiplePeopleWarningActive) {
            updateMultiplePeopleFeedback('Multiple people detected', 'Please ensure only you are visible in the video frame.', 'error', 'MULTIPLE PEOPLE');
        } else {
            updateMultiplePeopleFeedback('Single-person frame', 'Good. Only one person is visible.', 'good', 'CLEAR');
        }
    } else {
        multiplePeopleSince = 0;
        singlePersonSince = 0;
        if (multiplePeopleWarningActive) {
            updateMultiplePeopleFeedback('Multiple people detected', 'Please ensure only you are visible in the video frame.', 'error', 'MULTIPLE PEOPLE');
        } else {
            updateMultiplePeopleFeedback('No face detected', 'Move into the frame and keep your face visible.', 'warning', 'NO FACE');
        }
    }
    return multiplePeopleWarningActive;
}

// LIVE LIGHTING COACH
const lightingFeedback = byId('lightingFeedback');
const lightingTitle = byId('lightingTitle');
const lightingText = byId('lightingText');
const lightingIcon = byId('lightingIcon');
const lightingStatus = byId('lightingStatus');

let lightingAnimationId = null;
let lightingEnabled = false;
let lightingLastUpdate = 0;
let lightingLoading = false;

// LIGHTWEIGHT FACE SHARPNESS (Laplacian variance, no ML model required)
const sharpnessFeedback = byId('sharpnessFeedback');
const sharpnessTitle = byId('sharpnessTitle');
const sharpnessText = byId('sharpnessText');
const sharpnessStatus = byId('sharpnessStatus');
const sharpCanvas = document.createElement('canvas');
sharpCanvas.width = 160; sharpCanvas.height = 120;
const sharpContext = sharpCanvas.getContext('2d', { willReadFrequently: true });
let sharpnessLastUpdate = 0;
let sharpnessLowSince = 0;
function updateSharpness(title, message, type, status) {
  sharpnessFeedback.className = `compact-coach-item ${type}`;
  sharpnessTitle.textContent = title; sharpnessText.textContent = message; sharpnessStatus.textContent = status;
}
function analyseFaceSharpness(landmarks, timestamp) {
  if (!preview || preview.readyState < 2 || !sharpContext || !landmarks?.length) return;
  if (timestamp - sharpnessLastUpdate < 900) return; sharpnessLastUpdate = timestamp;
  try {
    sharpContext.drawImage(preview, 0, 0, 160, 120);
    const pts = landmarks[0];
    let minX=1,minY=1,maxX=0,maxY=0;
    for (const pt of pts) { minX=Math.min(minX,pt.x); minY=Math.min(minY,pt.y); maxX=Math.max(maxX,pt.x); maxY=Math.max(maxY,pt.y); }
    const x=Math.max(0,Math.floor(minX*160)), y=Math.max(0,Math.floor(minY*120));
    const w=Math.min(160-x,Math.ceil((maxX-minX)*160)), h=Math.min(120-y,Math.ceil((maxY-minY)*120));
    if(w<18||h<18) return;
    const data=sharpContext.getImageData(x,y,w,h).data;
    const gray=new Float32Array(w*h);
    for(let i=0,j=0;i<data.length;i+=4,j++) gray[j]=.299*data[i]+.587*data[i+1]+.114*data[i+2];
    let sum=0,sumSq=0,count=0;
    for(let yy=1;yy<h-1;yy++) for(let xx=1;xx<w-1;xx++){
      const i=yy*w+xx; const lap=gray[i-1]+gray[i+1]+gray[i-w]+gray[i+w]-4*gray[i]; sum+=lap;sumSq+=lap*lap;count++;
    }
    const variance=(sumSq/count)-(sum/count)**2;
    if(variance<48){ if(!sharpnessLowSince) sharpnessLowSince=timestamp; if(timestamp-sharpnessLowSince>1800) updateSharpness('Face appears blurry','Move slightly closer, improve focus, or clean the camera lens.','error','BLUR DETECTED'); else updateSharpness('Checking focus…','Hold still while focus is checked.','warning','CHECKING'); }
    else if(variance<105){sharpnessLowSince=0;updateSharpness('Slightly soft image','Try improving focus or moving closer.','warning','SOFT');}
    else {sharpnessLowSince=0;updateSharpness('Face looks sharp','Your face is clearly focused.','good','CLEAR');}
  } catch(e){console.warn('Sharpness analysis:',e);}
}

// LOCAL AUDIO QUALITY MONITOR: YAMNet sound classification + basic level/clipping checks.
// YAMNet is loaded on demand from MediaPipe CDN and processes microphone audio locally.
const audioFeedback=byId('audioFeedback'), audioTitle=byId('audioTitle'), audioText=byId('audioText'), audioStatus=byId('audioStatus');
let audioContext=null,audioAnalyser=null,audioMonitorId=null,audioSource=null,audioProcessor=null;
let yamnetClassifier=null,yamnetReadyPromise=null,yamnetWindowBuffer=[],yamnetClassHistory=[];
function updateAudioFeedback(title,message,type,status){audioFeedback.className=`compact-coach-item ${type}`;audioTitle.textContent=title;audioText.textContent=message;audioStatus.textContent=status;}
async function loadYamnetClassifier(){
  if(yamnetClassifier)return yamnetClassifier;
  if(yamnetReadyPromise)return yamnetReadyPromise;
  yamnetReadyPromise=(async()=>{
    updateAudioFeedback('Loading sound classifier','Downloading the lightweight sound model for local background-audio checks…','warning','LOADING MODEL');
    const mp=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@latest/+esm');
    const resolver=await mp.FilesetResolver.forAudioTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@latest/wasm');
    yamnetClassifier=await mp.AudioClassifier.createFromOptions(resolver,{
      baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/latest/yamnet.tflite'},
      runningMode:'AUDIO_CLIPS',maxResults:8
    });
    updateAudioFeedback('Sound classifier ready','Audio is analysed locally for speech, conversation, music, and environmental sounds.','good','AI AUDIO ACTIVE');
    return yamnetClassifier;
  })();
  try{return await yamnetReadyPromise;}catch(err){yamnetReadyPromise=null;console.warn('YAMNet load failed; using basic audio meter',err);updateAudioFeedback('AI sound classifier unavailable','Basic microphone level and clipping checks are active. Check your internet connection to load the sound model.','warning','BASIC MODE');return null;}
}
function processYamnetWindow(samples){
  if(!yamnetClassifier||samples.length!==15600)return;
  try{
    const results=yamnetClassifier.classify(samples,16000);
    const resultList=Array.isArray(results)?results:[results];
    const rawCats=resultList.flatMap(r=>r?.classifications?.flatMap(h=>h?.categories||[])||[]);
    const cats=rawCats.map(c=>({name:String(c.categoryName||c.displayName||'').toLowerCase(),score:c.score||0}));
    const top=cats[0]||{name:'',score:0};
    const music=cats.find(c=>c.name.includes('music')||c.name.includes('singing'));
    const conversation=cats.find(c=>['conversation','speech babble','babbling','crowd','children shouting','people talking'].some(k=>c.name.includes(k)));
    const noise=cats.find(c=>['traffic','vehicle','engine','fan','air conditioning','wind','rain','vacuum','mechanical','noise'].some(k=>c.name.includes(k)));
    const speech=cats.find(c=>c.name==='speech'||c.name.includes('speech'));
    const event={top, musicScore:music?.score||0,conversationScore:conversation?.score||0,noiseScore:noise?.score||0,speechScore:speech?.score||0};
    yamnetClassHistory.push(event);if(yamnetClassHistory.length>5)yamnetClassHistory.shift();
    const last3=yamnetClassHistory.slice(-3);
    const musicHits=last3.filter(x=>x.musicScore>.38).length;
    const conversationHits=last3.filter(x=>x.conversationScore>.28 || (x.top.name.includes('conversation')&&x.top.score>.3)).length;
    const noiseHits=last3.filter(x=>x.noiseScore>.35).length;
    if(conversationHits>=2){updateAudioFeedback('Multiple voices / conversation detected','Conversation-like audio detected. Ask others to stop talking and record in a quiet room.','error','CONVERSATION');}
    else if(musicHits>=2){updateAudioFeedback('Background music detected','Music is being picked up. Turn it off before recording your video resume.','error','MUSIC');}
    else if(noiseHits>=2){updateAudioFeedback('Background noise detected','Environmental noise is being picked up. Move to a quieter place or reduce the noise source.','warning','BACKGROUND NOISE');}
    else if(top.name==='speech'&&top.score>.45){updateAudioFeedback('Speech detected','Your voice is detected. Keep the room quiet and speak naturally.','good','VOICE DETECTED');}
    else if(top.score>.35){updateAudioFeedback('Sound detected','Detected: '+top.name+'. Keep the recording environment quiet.','warning','CHECK SOUND');}
    else updateAudioFeedback('Audio environment looks clear','No strong music, conversation, or environmental sound detected in recent windows.','good','CLEAR');
  }catch(err){console.warn('YAMNet inference failed',err);}
}
function startAudioMonitoring(mediaStream){
  stopAudioMonitoring();
  try{
    audioContext=new (window.AudioContext||window.webkitAudioContext)();
    audioAnalyser=audioContext.createAnalyser();audioAnalyser.fftSize=4096;audioAnalyser.smoothingTimeConstant=0.08;
    audioSource=audioContext.createMediaStreamSource(mediaStream);audioSource.connect(audioAnalyser);
    const samples=new Float32Array(audioAnalyser.fftSize);
    let history=[],lastTick=0;
    // ScriptProcessor feeds a 16-kHz mono stream to YAMNet. Its output is muted to avoid feedback.
    audioProcessor=audioContext.createScriptProcessor(4096,1,1);
    audioProcessor.onaudioprocess=(event)=>{
      const input=event.inputBuffer.getChannelData(0),out=event.outputBuffer.getChannelData(0);out.fill(0);
      if(!yamnetClassifier)return;
      const rate=audioContext.sampleRate/16000;
      const outputCount=Math.max(1,Math.round(input.length/rate));
      for(let n=0;n<outputCount;n++){
        const pos=Math.min(input.length-1,n*input.length/outputCount),i=Math.floor(pos),frac=pos-i;
        const next=Math.min(input.length-1,i+1);
        yamnetWindowBuffer.push(input[i]*(1-frac)+input[next]*frac);
      }
      while(yamnetWindowBuffer.length>=15600){const win=yamnetWindowBuffer.splice(0,15600);processYamnetWindow(Float32Array.from(win));}
    };
    audioSource.connect(audioProcessor);audioProcessor.connect(audioContext.destination);
    loadYamnetClassifier();
    const spectrum=new Float32Array(audioAnalyser.frequencyBinCount);
    function tick(now){
      if(!audioAnalyser)return;
      if(now-lastTick<160){audioMonitorId=requestAnimationFrame(tick);return;}lastTick=now;
      audioAnalyser.getFloatTimeDomainData(samples);audioAnalyser.getFloatFrequencyData(spectrum);
      let sum=0,peak=0;for(const v of samples){sum+=v*v;peak=Math.max(peak,Math.abs(v));}
      const rms=Math.sqrt(sum/samples.length),db=20*Math.log10(Math.max(rms,1e-6));
      history.push(db);if(history.length>8)history.shift();
      const avgDb=history.reduce((a,x)=>a+x,0)/history.length;
      if(peak>.985)updateAudioFeedback('Audio clipping','Sound is distorting. Reduce microphone gain or move slightly farther away.','error','CLIPPING');
      else if(avgDb<-48)updateAudioFeedback('Audio too quiet','Speak louder or move closer to the microphone.','warning','LOW LEVEL');
      // Don't overwrite YAMNet's more meaningful sound classifications during normal level checks.
      else if(!yamnetClassifier&&!yamnetReadyPromise)updateAudioFeedback('Audio level looks good','Microphone level is acceptable. AI sound classification will check for music and background noise.','good','LEVEL OK');
      audioMonitorId=requestAnimationFrame(tick);
    }
    tick();
  }catch(e){console.warn('Audio monitor unavailable',e);updateAudioFeedback('Audio check unavailable','Browser audio analysis is not supported here.','warning','UNAVAILABLE');}
}
function stopAudioMonitoring(){if(audioMonitorId!==null)cancelAnimationFrame(audioMonitorId);audioMonitorId=null;audioAnalyser=null;if(audioProcessor){audioProcessor.onaudioprocess=null;try{audioProcessor.disconnect();}catch{}audioProcessor=null;}if(audioSource){try{audioSource.disconnect();}catch{}}audioSource=null;if(audioContext){audioContext.close().catch(()=>{});audioContext=null;}yamnetWindowBuffer=[];yamnetClassHistory=[];}
const lightingCanvas = document.createElement('canvas');
const lightingContext = lightingCanvas.getContext('2d', {
    willReadFrequently: true
});

lightingCanvas.width = 160;
lightingCanvas.height = 120;
function analyseLighting() {
    if (!preview || preview.readyState < 2 || !lightingContext) {
        return;
    }

    try {
        lightingContext.drawImage(preview, 0, 0, 160, 120);

        const frame = lightingContext.getImageData(0, 0, 160, 120);
        const pixels = frame.data;

        let totalBrightness = 0;
        let leftBrightness = 0;
        let rightBrightness = 0;

        let totalPixels = 0;
        let halfPixels = 0;

        for (let y = 15; y < 100; y++) {
            for (let x = 20; x < 140; x++) {
                const index = (y * 160 + x) * 4;

                const r = pixels[index];
                const g = pixels[index + 1];
                const b = pixels[index + 2];

                const brightness =
                    0.2126 * r +
                    0.7152 * g +
                    0.0722 * b;

                totalBrightness += brightness;
                totalPixels++;

                if (x < 80) {
                    leftBrightness += brightness;
                    halfPixels++;
                } else {
                    rightBrightness += brightness;
                }
            }
        }

        const averageBrightness = totalBrightness / totalPixels;
        const leftAverage = leftBrightness / halfPixels;
        const rightAverage = rightBrightness / halfPixels;

        const brightnessDifference = Math.abs(
            leftAverage - rightAverage
        );

        updateLightingFeedback(
            averageBrightness,
            brightnessDifference
        );


    } catch (error) {
        console.error("Lighting analysis error:", error);
    }
}


function updateLightingFeedback(brightness, difference) {
    if (!lightingFeedback) return;

    if (brightness < 70) {
        if (lightingTitle) lightingTitle.textContent = "Low Lighting";
        if (lightingText) {
            lightingText.textContent =
                "Move towards a light source or turn on another light.";
        }
        if (lightingIcon) lightingIcon.textContent = "🌙";
        if (lightingStatus) lightingStatus.textContent = "NEEDS IMPROVEMENT";

    } else if (brightness > 190) {
        if (lightingTitle) lightingTitle.textContent = "Excessive Lighting";
        if (lightingText) {
            lightingText.textContent =
                "Reduce direct light or move away from the bright source.";
        }
        if (lightingIcon) lightingIcon.textContent = "☀️";
        if (lightingStatus) lightingStatus.textContent = "NEEDS IMPROVEMENT";

    } else if (difference > 35) {
        if (lightingTitle) lightingTitle.textContent = "Uneven Lighting";
        if (lightingText) {
            lightingText.textContent =
                "Try positioning a light source in front of you.";
        }
        if (lightingIcon) lightingIcon.textContent = "💡";
        if (lightingStatus) lightingStatus.textContent = "ADJUST LIGHTING";

    } else {
        if (lightingTitle) lightingTitle.textContent = "Good Lighting";
        if (lightingText) {
            lightingText.textContent =
                "Your face should be clearly visible during the interview.";
        }
        if (lightingIcon) lightingIcon.textContent = "✨";
        if (lightingStatus) lightingStatus.textContent = "GOOD";
    }

    lightingFeedback.className = `compact-coach-item ${
        lightingStatus?.textContent === "GOOD" ? "good" : "warning"
    }`;
}
function startLightingMonitoring() {
    if (lightingEnabled) return;

    lightingEnabled = true;

    function monitorLighting(timestamp) {
        if (!lightingEnabled) return;

        if (timestamp - lightingLastUpdate >= 500) {
            analyseLighting();
            lightingLastUpdate = timestamp;
        }

        lightingAnimationId = requestAnimationFrame(monitorLighting);
    }

    lightingAnimationId = requestAnimationFrame(monitorLighting);
}


function stopLightingMonitoring() {
    lightingEnabled = false;

    if (lightingAnimationId !== null) {
        cancelAnimationFrame(lightingAnimationId);
        lightingAnimationId = null;
    }
}
let eyeContactLastUpdate = 0;
let eyeContactLoading = false;
let eyeContactEnabled = false;
// Eye gaze smoothing
let gazeHistory = [];
const GAZE_HISTORY_SIZE = 5;

let postureLastMessage = '';
let postureMessageSince = 0;
let postureLastUpdate = 0;
let postureLoading = false;
let postureEnabled = false;

// Detector files: served by this app (offline) if setup_offline.py has run, else from the internet.
let mediapipeSourcesPromise = null;
function mediapipeSources() {
  mediapipeSourcesPromise ??= (async () => {
    const local = '/vendor/mediapipe';
    const offline = {
      bundle: `${local}/vision_bundle.mjs`,
      wasm: `${local}/wasm`,
      pose: `${local}/models/pose_landmarker_lite.task`,
      face: `${local}/models/face_landmarker.task`
    };
    const checks = await Promise.all(
      [offline.bundle, offline.pose, offline.face].map((url) =>
        fetch(url, { method: 'HEAD' }).then((r) => r.ok, () => false))
    );
    if (checks.every(Boolean)) return offline;
    const cdn = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
    const models = 'https://storage.googleapis.com/mediapipe-models';
    return {
      bundle: `${cdn}/+esm`,
      wasm: `${cdn}/wasm`,
      pose: `${models}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`,
      face: `${models}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`
    };
  })();
  return mediapipeSourcesPromise;
}

  const promptSets = {
    'General Fresher': [
      ['Introduce yourself', 'Tell us about yourself, your educational background and what motivated you to pursue this career.', '30–45 seconds', 'Start with your name and current focus.'],
      ['Highlight your skills', 'Which 2–3 skills have you developed, and how have you used them in your studies or practical work?', '30–40 seconds', 'Choose skills relevant to the role.'],
      ['Share a project or experience', 'Describe one project, internship or meaningful experience. What was your contribution?', '40–50 seconds', 'Explain your own contribution clearly.'],
      ['Show how you solve problems', 'Tell us about a challenge you faced and the steps you took to solve it.', '30–45 seconds', 'Use a real example and explain the outcome.'],
      ['Close with your motivation', 'Why are you interested in this opportunity, and what would you bring to the team?', '20–30 seconds', 'Finish with a confident, specific closing.']
    ],
    'Software Developer': [
      ['Introduce yourself', 'Summarise your education and what interests you about building software.', '30–45 seconds', 'Connect your interest to something you have built.'],
      ['Highlight your technical skills', 'Which programming languages, frameworks and development tools do you use most confidently?', '30–40 seconds', 'Mention your strongest skills, not every tool you know.'],
      ['Explain a project', 'Walk us through a software project: the problem, your technical contribution and the result.', '40–50 seconds', 'Be specific about your individual contribution.'],
      ['Discuss problem-solving', 'Describe a bug or technical challenge you faced and how you approached it.', '30–45 seconds', 'Explain your reasoning, not just the fix.'],
      ['Explain your fit', 'Why this developer role, and how would you contribute to the engineering team?', '20–30 seconds', 'Connect your skills to the role.']
    ],
    'AI/ML Engineer': [
      ['Introduce yourself', 'Describe your academic background and what drew you to artificial intelligence and machine learning.', '30–45 seconds', 'Mention a genuine area of AI/ML interest.'],
      ['Highlight your technical foundation', 'Discuss your Python, data handling, machine learning and model evaluation skills.', '30–40 seconds', 'Give evidence of how you have used these skills.'],
      ['Explain an AI/ML project', 'Describe a model or AI project: its objective, dataset, approach and your contribution.', '40–50 seconds', 'Mention how you evaluated the result.'],
      ['Discuss a technical challenge', 'What was one challenge involving data, model performance or debugging, and how did you address it?', '30–45 seconds', 'Show your process and what you learned.'],
      ['Explain your motivation', 'Why are you pursuing this AI/ML role, and what would you like to contribute or learn?', '20–30 seconds', 'Keep your motivation practical and specific.']
    ],
    'Cybersecurity Analyst': [
      ['Introduce yourself', 'Introduce your education and explain what interests you about cybersecurity.', '30–45 seconds', 'Connect your interest to security or networking.'],
      ['Highlight your security foundation', 'Talk about networking, operating systems, security fundamentals or tools you have practised.', '30–40 seconds', 'Mention only tools and concepts you can explain.'],
      ['Explain a relevant project', 'Describe a cybersecurity lab, project or practical exercise and what you personally did.', '40–50 seconds', 'Explain the problem and your approach.'],
      ['Demonstrate your response thinking', 'How would you begin investigating a suspicious alert or potential security incident?', '30–45 seconds', 'Structure your answer: validate, investigate, document, escalate.'],
      ['Explain your fit', 'Why this analyst role, and how would your learning mindset help the security team?', '20–30 seconds', 'Show curiosity, care and willingness to learn.']
    ],
    'Data Analyst': [
      ['Introduce yourself', 'Summarise your education and why you are interested in working with data.', '30–45 seconds', 'Mention what you enjoy discovering from data.'],
      ['Highlight your analytical skills', 'Discuss your experience with Python, SQL, spreadsheets, statistics or visualisation tools.', '30–40 seconds', 'Connect tools to tasks you have completed.'],
      ['Explain a data project', 'Describe a dataset you worked with, the analysis you performed and what you found.', '40–50 seconds', 'Share a meaningful result or insight.'],
      ['Discuss data challenges', 'How did you handle missing, inconsistent or confusing data in a project?', '30–45 seconds', 'Explain the checks you performed.'],
      ['Explain your motivation', 'Why this data analyst role, and how would your analysis support better decisions?', '20–30 seconds', 'Link analysis to useful outcomes.']
    ],
    'Web Developer': [
      ['Introduce yourself', 'Tell us about your education and your interest in creating useful web experiences.', '30–45 seconds', 'Mention the kind of websites or apps you enjoy building.'],
      ['Highlight your web skills', 'Discuss your experience with HTML, CSS, JavaScript and any frameworks or backend tools.', '30–40 seconds', 'Explain what you can build with them.'],
      ['Walk through a website project', 'Describe a website you developed, the features you implemented and your contribution.', '40–50 seconds', 'Mention one feature you are proud of.'],
      ['Discuss a development challenge', 'Tell us about a UI, browser or integration issue you faced and how you solved it.', '30–45 seconds', 'Explain how you tested your fix.'],
      ['Explain your fit', 'Why this web development role, and what would you bring to the team?', '20–30 seconds', 'Connect your experience to their needs.']
    ],
    'Cloud Engineer': [
      ['Introduce yourself', 'Summarise your education and interest in cloud platforms and infrastructure.', '30–45 seconds', 'Mention a cloud concept or service you have explored.'],
      ['Highlight your technical foundation', 'Discuss networking, Linux, scripting, cloud services or deployment tools you know.', '30–40 seconds', 'Be clear about hands-on versus theoretical knowledge.'],
      ['Explain a cloud or deployment project', 'Describe an application or service you deployed, configured or explored.', '40–50 seconds', 'Explain the architecture at a high level.'],
      ['Discuss troubleshooting', 'How would you start investigating an application that has become unavailable?', '30–45 seconds', 'Use a logical step-by-step approach.'],
      ['Explain your motivation', 'Why cloud engineering, and how would you keep developing your technical skills?', '20–30 seconds', 'Show curiosity and ownership.']
    ],
    'Other': [
      ['Introduce yourself', 'Tell us about yourself, your education and the professional direction you want to pursue.', '30–45 seconds', 'Start with your name and current focus.'],
      ['Highlight your relevant skills', 'Which skills make you a good match for this role? Give a brief example.', '30–40 seconds', 'Choose skills that matter for this role.'],
      ['Share an achievement', 'Describe a project, internship or achievement that demonstrates your abilities.', '40–50 seconds', 'Focus on your personal contribution.'],
      ['Discuss a challenge', 'Describe a challenge you faced and how you worked through it.', '30–45 seconds', 'Explain what you learned.'],
      ['Explain your motivation', 'Why are you interested in this opportunity, and what can you contribute?', '20–30 seconds', 'Close with a clear reason.']
    ]
  };

  let prompts = promptSets['General Fresher'];
  let currentPrompt = 0;
  let stream = null;
  let recorder = null;
  let chunks = [];
  let selectedMode = 'guided';
  let recordingStartedAt = null;
  let recordingBlobUrl = null;
  let promptTimer = null;
  let allPromptsCompleted = false;

// Time allocated to each prompt, in seconds
const promptDurations = [35, 35, 45, 35, 25];

  function activeRole() {
    return roleSelect.value === 'Other' ? (customRole.value.trim() || 'your target role') : roleSelect.value;
  }

  function renderPrompt() {
    const prompt = prompts[currentPrompt];
    byId('promptTitle').textContent = prompt[0];
    byId('promptText').textContent = prompt[1];
    byId('promptDuration').textContent = `◷ ${prompt[2]}`;
    byId('promptTip').textContent = `Tip: ${prompt[3]}`;
    byId('promptCount').innerHTML = `${String(currentPrompt + 1).padStart(2, '0')} <span>/ 05</span>`;
    byId('previousPrompt').disabled = currentPrompt === 0;
    byId('nextPrompt').textContent = currentPrompt === prompts.length - 1 ? 'Finish prompts ✓' : 'Next prompt →';
    byId('promptProgress').innerHTML = prompts.map((_, index) => `<span class="${index < currentPrompt ? 'done' : ''} ${index === currentPrompt ? 'filled' : ''}"></span>`).join('');
    [...roadmapItems.children].forEach((item, index) => item.classList.toggle('current', index === currentPrompt));
  }
  function startPromptTimer() {
  // Always begin the recording with the first prompt.
  currentPrompt = 0;
  allPromptsCompleted = false;
  renderPrompt();

  let elapsedMilestones = [];
  let total = 0;

  promptDurations.forEach((duration) => {
    total += duration;
    elapsedMilestones.push(total);
  });

  promptTimer = setInterval(() => {
    if (!recordingStartedAt) return;

    const elapsedSeconds = Math.floor(
      (Date.now() - recordingStartedAt) / 1000
    );

    // Find which prompt should currently be displayed.
    let targetPrompt = 0;

    while (
      targetPrompt < elapsedMilestones.length - 1 &&
      elapsedSeconds >= elapsedMilestones[targetPrompt]
    ) {
      targetPrompt++;
    }

    if (targetPrompt > currentPrompt) {
      currentPrompt = targetPrompt;
      renderPrompt();

      statusText.textContent =
        `Now discussing: ${prompts[currentPrompt][0]}.`;
    }

    // All five prompts have completed their suggested time.
    if (elapsedSeconds >= total && !allPromptsCompleted) {
      allPromptsCompleted = true;

      statusText.textContent =
        'All five prompts completed! You can now finish your closing statement and stop recording.';

      clearInterval(promptTimer);
      promptTimer = null;
    }
  }, 500);
}

function stopPromptTimer() {
  if (promptTimer) {
    clearInterval(promptTimer);
    promptTimer = null;
  }
}
// ========================================
// LIVE POSTURE DETECTION
// ========================================

function updatePostureFeedback(title, message, type = 'good') {
    if (!postureFeedback) return;

    postureFeedback.className = `compact-coach-item ${type}`;
    postureFeedbackTitle.textContent = title;
    postureFeedbackText.textContent = message;

    postureFeedbackIcon.textContent =
        type === 'good' ? '✓' :
        type === 'warning' ? '!' :
        '◎';
    if (postureStatus) postureStatus.textContent = type === 'good' ? 'GOOD' : type === 'warning' ? 'ADJUST' : 'CHECK';
}

async function initializePostureDetector() {
    if (postureLoading) return;
    if (poseLandmarker) {
        startPostureMonitoring();
        return;
    }

    postureLoading = true;
    postureStatus.textContent = 'LOADING';

    try {
        const files = await mediapipeSources();
        const vision = await import(files.bundle);
        const fileset = await vision.FilesetResolver.forVisionTasks(files.wasm);

        poseLandmarker = await vision.PoseLandmarker.createFromOptions(
            fileset,
            {
                baseOptions: {
                    modelAssetPath:
                        files.pose
                },
                runningMode: 'VIDEO',
                numPoses: 1,
                minPoseDetectionConfidence: 0.5,
                minTrackingConfidence: 0.5
            }
        );

        postureStatus.textContent = 'ACTIVE';
        postureEnabled = true;

        updatePostureFeedback(
            'Posture coach is ready',
            'Keep your head and shoulders visible. We will guide you during your recording.',
            'good'
        );

        startPostureMonitoring();

    } catch (error) {
        console.error('Posture detector error:', error);

        postureStatus.textContent = 'UNAVAILABLE';

        updatePostureFeedback(
            'Posture detection unavailable',
            'Run python setup_offline.py once (or connect to the internet), then refresh.',
            'warning'
        );
    } finally {
        postureLoading = false;
    }
}

function startPostureMonitoring() {
    stopPostureMonitoring();

    if (!poseLandmarker || !stream) return;

    postureEnabled = true;

    function analyseFrame(timestamp) {
        if (!postureEnabled || !stream) return;

        postureAnimationId = requestAnimationFrame(analyseFrame);

        // Analyse approximately 5 frames per second.
        if (timestamp - postureLastUpdate < 200) return;

        postureLastUpdate = timestamp;

        if (
            preview.readyState < 2 ||
            preview.videoWidth === 0 ||
            preview.videoHeight === 0
        ) return;

        try {
            const result = poseLandmarker.detectForVideo(
                preview,
                timestamp
            );

            analysePosture(result);
        } catch (error) {
            console.error('Posture analysis error:', error);
        }
    }

    postureAnimationId = requestAnimationFrame(analyseFrame);
}

function stopPostureMonitoring() {
    postureEnabled = false;

    if (postureAnimationId !== null) {
        cancelAnimationFrame(postureAnimationId);
        postureAnimationId = null;
    }
}

function analysePosture(result) {
    const pose = result.landmarks?.[0];

    if (!pose) {
        updatePostureFeedback(
            'Person not detected',
            'Move into the camera frame and keep your upper body visible.',
            'warning'
        );
        return;
    }

    const leftShoulder = pose[11];
    const rightShoulder = pose[12];
    const nose = pose[0];

    if (
        !leftShoulder ||
        !rightShoulder ||
        !nose ||
        leftShoulder.visibility < 0.5 ||
        rightShoulder.visibility < 0.5
    ) {
        updatePostureFeedback(
            'Adjust your position',
            'Keep your face and both shoulders clearly visible.',
            'warning'
        );
        return;
    }

    const shoulderAngle = Math.atan2(
    Math.abs(rightShoulder.y - leftShoulder.y),
    Math.abs(rightShoulder.x - leftShoulder.x)
) * (180 / Math.PI);

    const shoulderTilt = shoulderAngle;


    const shoulderCenterY =
        (leftShoulder.y + rightShoulder.y) / 2;

    const headOffset = Math.abs(
        nose.x - (leftShoulder.x + rightShoulder.x) / 2
    );

    const shoulderWidth = Math.abs(
        rightShoulder.x - leftShoulder.x
    );

    if (shoulderWidth < 0.05) {
        updatePostureFeedback(
            'Move slightly closer',
            'Your shoulders are too small in the frame for reliable posture analysis.',
            'warning'
        );
        return;
    }

    if (shoulderTilt > 12) {
        updatePostureFeedback(
            'Straighten your shoulders',
            'Your shoulders appear tilted. Sit upright and keep both shoulders level.',
            'warning'
        );
        return;
    }

    if (headOffset / shoulderWidth > 0.25) {
        updatePostureFeedback(
            'Keep your head centred',
            'Your head appears shifted to one side. Face the camera naturally.',
            'warning'
        );
        return;
    }
    
    if (shoulderCenterY > 0.85) {
        updatePostureFeedback(
            'Adjust your camera position',
            'Your upper body is positioned too low in the frame.',
            'warning'
        );
        return;
    }

    updatePostureFeedback(
        'Good posture!',
        'Your shoulders look balanced and your head is centred. Maintain this position while speaking.',
        'good'
    );
}


// ========================================
// LIVE EYE CONTACT DETECTION
// ========================================

function updateEyeContactFeedback(title, message, type = 'good') {
    if (!eyeContactFeedback) return;

    eyeContactFeedback.className = `compact-coach-item ${type}`;
    eyeContactTitle.textContent = title;
    eyeContactText.textContent = message;

    eyeContactIcon.textContent =
        type === 'good' ? '✓' :
        type === 'warning' ? '!' :
        '◎';
    if (eyeContactStatus) eyeContactStatus.textContent = type === 'good' ? 'GOOD' : type === 'warning' ? 'ADJUST' : 'CHECK';
}

async function initializeEyeContactDetector() {
    if (eyeContactLoading) return;
    if (faceLandmarker) {
        gazeHistory = [];
        startEyeContactMonitoring();
        return;
    }

    eyeContactLoading = true;
    eyeContactStatus.textContent = 'LOADING';

    try {
        const files = await mediapipeSources();
        const vision = await import(files.bundle);
        const fileset = await vision.FilesetResolver.forVisionTasks(files.wasm);

        faceLandmarker = await vision.FaceLandmarker.createFromOptions(
            fileset,
            {
                baseOptions: {
                    modelAssetPath:
                        files.face
                },
                runningMode: 'VIDEO',
                numFaces: 5,
                minFaceDetectionConfidence: 0.5,
                minFacePresenceConfidence: 0.5,
                minTrackingConfidence: 0.5
            }
        );

        eyeContactStatus.textContent = 'ACTIVE';

        updateEyeContactFeedback(
            'Eye-contact coach is ready',
            'Look towards the camera lens while speaking naturally.',
            'good'
        );

        startEyeContactMonitoring();

    } catch (error) {
        console.error('Eye-contact detector error:', error);

        eyeContactStatus.textContent = 'UNAVAILABLE';

        updateEyeContactFeedback(
            'Eye-contact detection unavailable',
            'Run python setup_offline.py once (or connect to the internet), then refresh.',
            'warning'
        );
    } finally {
        eyeContactLoading = false;
    }
}

function startEyeContactMonitoring() {
    stopEyeContactMonitoring();

    if (!faceLandmarker || !stream) return;

    eyeContactEnabled = true;

    function analyseFaceFrame(timestamp) {
        if (!eyeContactEnabled || !stream) return;

        eyeContactAnimationId = requestAnimationFrame(analyseFaceFrame);

        if (timestamp - eyeContactLastUpdate < 250) return;

        eyeContactLastUpdate = timestamp;

        if (
            preview.readyState < 2 ||
            preview.videoWidth === 0 ||
            preview.videoHeight === 0
        ) return;

        try {
            const result = faceLandmarker.detectForVideo(
                preview,
                timestamp
            );

            const detectedFaceCount = result.faceLandmarks?.length || 0;
            const multiplePeopleDetected = monitorFaceCount(detectedFaceCount, timestamp);
            if (multiplePeopleDetected) {
                gazeHistory = [];
                updateEyeContactFeedback(
                    'Multiple people in frame',
                    'For eye-contact coaching, keep only yourself visible in the frame.',
                    'warning'
                );
            } else {
                analyseEyeContact(result);
                if (detectedFaceCount === 1) analyseFaceSharpness(result.faceLandmarks, timestamp);
            }

        } catch (error) {
            console.error('Eye-contact analysis error:', error);
        }
    }

    eyeContactAnimationId = requestAnimationFrame(analyseFaceFrame);
}

function stopEyeContactMonitoring() {
    eyeContactEnabled = false;

    if (eyeContactAnimationId !== null) {
        cancelAnimationFrame(eyeContactAnimationId);
        eyeContactAnimationId = null;
    }
}

function calculateEyePosition(face, irisIndex, cornerA, cornerB, upper, lower) {
    const iris = face[irisIndex];
    const eyeCornerA = face[cornerA];
    const eyeCornerB = face[cornerB];
    const upperLid = face[upper];
    const lowerLid = face[lower];

    if (!iris || !eyeCornerA || !eyeCornerB ||
        !upperLid || !lowerLid) {
        return null;
    }

    const eyeWidth = Math.abs(eyeCornerB.x - eyeCornerA.x);
    const eyeHeight = lowerLid.y - upperLid.y;

    // Reject unreliable eye measurements
if (
    eyeWidth < 0.01 ||
    eyeHeight <= 0.008 ||
    !Number.isFinite(eyeWidth) ||
    !Number.isFinite(eyeHeight)
) {
    return null;
}

const horizontal =
    (iris.x - Math.min(eyeCornerA.x, eyeCornerB.x)) / eyeWidth;

const vertical =
    (iris.y - upperLid.y) / eyeHeight;

// Reject abnormal landmark positions
    if (
        horizontal < -0.1 || horizontal > 1.1 ||
        vertical < -0.1 || vertical > 1.1
    ) {
        return null;
    }

    return {
        horizontal,
        vertical
    };
}

function classifyGaze(eyeA, eyeB) {
    if (!eyeA || !eyeB) return 'uncertain';

    // Horizontal direction thresholds
    const lookingLeft =
        eyeA.horizontal > 0.577 &&
        eyeB.horizontal > 0.686;

    const lookingRight =
        eyeA.horizontal < 0.339 &&
        eyeB.horizontal < 0.455;

    // Vertical direction thresholds
    const lookingUp =
        eyeA.vertical < 0.434 &&
        eyeB.vertical < 0.436;

    const lookingDown =
        eyeA.vertical > 0.479 &&
        eyeB.vertical > 0.515;

    const directions = [
        lookingLeft && 'left',
        lookingRight && 'right',
        lookingUp && 'up',
        lookingDown && 'down'
    ].filter(Boolean);

    // Avoid reporting conflicting directions.
    if (directions.length > 1) return 'uncertain';

    if (directions.length === 1) return directions[0];

    // Straight-ahead tolerance around the calibrated baseline.
    const horizontalStraight =
        Math.abs(eyeA.horizontal - 0.427) < 0.055 &&
        Math.abs(eyeB.horizontal - 0.598) < 0.055;

    const verticalStraight =
        Math.abs(eyeA.vertical - 0.464) < 0.035 &&
        Math.abs(eyeB.vertical - 0.477) < 0.035;

    if (horizontalStraight && verticalStraight) {
        return 'straight';
    }

    return 'uncertain';
}

function smoothGazeDirection(direction) {
    gazeHistory.push(direction);

    if (gazeHistory.length > GAZE_HISTORY_SIZE) {
        gazeHistory.shift();
    }

    const counts = {};

    gazeHistory.forEach(value => {
        counts[value] = (counts[value] || 0) + 1;
    });

    const mostFrequent = Object.entries(counts)
        .sort((a, b) => b[1] - a[1])[0];

    if (!mostFrequent || mostFrequent[1] < 3) {
        return 'checking';
    }

    return mostFrequent[0];
}

function analyseEyeContact(result) {
    const face = result.faceLandmarks?.[0];

    if (!face) {
        gazeHistory = [];

        updateEyeContactFeedback(
            'Face not detected',
            'Move into the camera frame and make sure your face is clearly visible.',
            'warning'
        );
        return;
    }

    const eyeA = calculateEyePosition(
        face, 468, 33, 133, 159, 145
    );

    const eyeB = calculateEyePosition(
        face, 473, 362, 263, 386, 374
    );

    if (!eyeA || !eyeB) {
        gazeHistory = [];

        updateEyeContactFeedback(
            'Eyes not clearly detected',
            'Keep both eyes visible and avoid moving too close to the camera.',
            'warning'
        );
        return;
    }


    // Check head position before evaluating gaze.
    const nose = face[1];
    const forehead = face[10];
    const chin = face[152];
    const leftFace = face[234];
    const rightFace = face[454];

    if (!nose || !forehead || !chin || !leftFace || !rightFace) {
        updateEyeContactFeedback(
            'Adjust your position',
            'Keep your face clearly visible to the camera.',
            'warning'
        );
        return;
    }

    const faceWidth = Math.abs(rightFace.x - leftFace.x);
    const faceHeight = Math.abs(chin.y - forehead.y);

    const noseOffset = Math.abs(
        nose.x - (leftFace.x + rightFace.x) / 2
    );

    if (faceWidth < 0.08 || faceHeight < 0.08) {
        gazeHistory = [];

        updateEyeContactFeedback(
            'Move slightly closer',
            'Your face is too small in the frame for reliable analysis.',
            'warning'
        );
        return;
    }

    const horizontalOffset = noseOffset / faceWidth;

    if (horizontalOffset > 0.18) {
        gazeHistory = [];

        updateEyeContactFeedback(
            'Face the camera',
            'Your face appears turned to one side. Gently turn towards the camera.',
            'warning'
        );
        return;
    }

    // Classify and smooth the eye direction.
    const rawDirection = classifyGaze(eyeA, eyeB);
    const gazeDirection = smoothGazeDirection(rawDirection);


    if (gazeDirection === 'checking') {
        updateEyeContactFeedback(
            'Checking eye direction',
            'Keep your head steady while we analyse your eye movement.',
            'warning'
        );
        return;
    }

    const feedback = {
        straight: {
            title: 'Excellent eye contact!',
            message: 'You are looking towards the camera. Maintain this natural eye contact while speaking.',
            type: 'good'
        },
        left: {
            title: 'Looking left',
            message: 'Your eyes are moving towards the left. Bring your gaze gently back towards the camera lens.',
            type: 'warning'
        },
        right: {
            title: 'Looking right',
            message: 'Your eyes are moving towards the right. Try bringing your gaze back towards the camera lens.',
            type: 'warning'
        },
        up: {
            title: 'Looking upward',
            message: 'Your eyes are directed upwards. Relax your gaze and look towards the camera lens.',
            type: 'warning'
        },
        down: {
            title: 'Looking downward',
            message: 'Your eyes are directed downwards. Raise your gaze gently towards the camera.',
            type: 'warning'
        },
        uncertain: {
            title: 'Adjust your eye contact',
            message: 'Keep your head steady and look towards the camera lens.',
            type: 'warning'
        }
    };

    const message = feedback[gazeDirection];

    updateEyeContactFeedback(
        message.title,
        message.message,
        message.type
    );
}



  function renderRoadmap() {
    roadmapItems.innerHTML = '';
    prompts.forEach((prompt, index) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = `roadmap-item${index === currentPrompt ? ' current' : ''}`;
      item.innerHTML = `<span class="roadmap-number">${String(index + 1).padStart(2, '0')}</span><span class="roadmap-copy"><strong></strong><small></small></span><span class="roadmap-arrow">↗</span>`;
      item.querySelector('strong').textContent = prompt[0];
      item.querySelector('small').textContent = prompt[2];
      item.addEventListener('click', () => {
        currentPrompt = index;
        renderPrompt();
        byId('coachCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      roadmapItems.appendChild(item);
    });
  }

  function setMode(mode) {
    selectedMode = mode;
    guidanceMode.value = mode;
    modeCards.forEach((card) => {
      const active = card.dataset.mode === mode;
      card.classList.toggle('active', active);
      card.setAttribute('aria-pressed', String(active));
    });
    const isGuided = mode === 'guided';
    guidedControls.hidden = !isGuided;
    continuousControls.hidden = isGuided;
    roadmap.hidden = isGuided;
    byId('promptCount').hidden = !isGuided;
    byId('promptProgress').hidden = !isGuided;
    renderPrompt();
  }

  function loadRolePrompts() {
    const key = roleSelect.value;
    prompts = promptSets[key] || promptSets['General Fresher'];
    currentPrompt = 0;
    renderRoadmap();
    renderPrompt();
    statusText.textContent = `Prompts updated for ${activeRole()}.`;
  }

  modeCards.forEach((card) => card.addEventListener('click', () => setMode(card.dataset.mode)));
  roleSelect.addEventListener('change', () => {
    customRoleWrap.hidden = roleSelect.value !== 'Other';
    loadRolePrompts();
  });
  customRole.addEventListener('input', () => {
    if (roleSelect.value === 'Other') statusText.textContent = `Custom role: ${activeRole()}.`;
  });
  byId('nextPrompt').addEventListener('click', () => {
    if (currentPrompt < prompts.length - 1) {
      currentPrompt += 1;
      renderPrompt();
    } else {
      statusText.textContent = 'You have reached the end of the prompt sequence. You can now record or review your answers.';
    }
  });
  byId('previousPrompt').addEventListener('click', () => {
    if (currentPrompt > 0) currentPrompt -= 1;
    renderPrompt();
  });
  byId('showCurrentPrompt').addEventListener('click', () => byId('coachCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' }));

  startCamera.addEventListener('click', async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      statusText.textContent = 'Camera access is not supported here. Open this app on localhost in Chrome or Edge, or upload a video.';
      return;
    }
    startCamera.disabled = true;
    statusText.textContent = 'Requesting camera and microphone permission…';
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true });
      multiplePeopleSince = 0;
      singlePersonSince = 0;
      multiplePeopleWarningActive = false;
      updateMultiplePeopleFeedback('Checking people…', 'Ensure only you are visible in the frame.', 'warning', 'WAITING');
      preview.controls = false;
      preview.removeAttribute('src');
      preview.srcObject = stream;
      await preview.play();
      placeholder.hidden = true;

// Start live posture coaching
initializePostureDetector();

// Start live eye-contact coaching
initializeEyeContactDetector();

// Start live lighting, face sharpness, and microphone quality monitoring
startLightingMonitoring();
startAudioMonitoring(stream);

      startRecord.disabled = false;
      startCamera.innerHTML = '<span>✓</span> Camera ready';
      studioState.innerHTML = '<span class="state-dot ready"></span> CAMERA READY';
      statusText.textContent = 'Camera and microphone are ready. Choose your prompt and start recording.';
    } catch (error) {
      startCamera.disabled = false;
      studioState.innerHTML = '<span class="state-dot"></span> CAMERA OFF';
      statusText.textContent = error.name === 'NotAllowedError'
        ? 'Permission was denied. Allow camera and microphone access in your browser settings, then try again.'
        : 'Could not start the camera. Check that another app is not using it, or upload a video instead.';
    }
  });

  startRecord.addEventListener('click', () => {
    if (!stream) {
      statusText.textContent = 'Enable your camera and microphone first.';
      return;
    }
    if (!window.MediaRecorder) {
      statusText.textContent = 'This browser does not support recording. Try the latest Chrome or Edge.';
      return;
    }
    try {
      chunks = [];
      const preferred = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
      const mimeType = preferred.find((type) => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data); };
      recorder.onerror = () => { statusText.textContent = 'A recording error occurred. Please try again.'; };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: recorder.mimeType || 'video/webm' });
        if (!blob.size) {
          statusText.textContent = 'The recording was empty. Please record again.';
          return;
        }
        const maxBytes = 100 * 1024 * 1024;
        if (blob.size > maxBytes) {
          statusText.textContent = 'This recording is larger than the 100 MB upload limit. Please record a shorter video or lower the recording resolution.';
          recIndicator.style.display = 'none';
          studioState.innerHTML = '<span class="state-dot"></span> FILE TOO LARGE';
          startRecord.disabled = false;
          stopRecord.disabled = true;
          return;
        }
        const extension = blob.type.includes('mp4') ? 'mp4' : 'webm';
        const file = new File([blob], `video_resume.${extension}`, { type: blob.type });

        recordedFile = file;
        saveRecord.disabled = false;
        saveRecord.textContent = 'Save Recording';

        try {
          const transfer = new DataTransfer();
          transfer.items.add(file);
          uploadInput.files = transfer.files;
          if (recordingBlobUrl) URL.revokeObjectURL(recordingBlobUrl);
          recordingBlobUrl = URL.createObjectURL(blob);
          preview.srcObject = null;
          preview.src = recordingBlobUrl;
          preview.controls = true;
          preview.play().catch(() => {});
          retakeRecord.disabled = false;
          saveRecord.disabled = false;
          saveRecord.textContent = 'Save Recording';
          statusText.textContent = `Recording ready (${(blob.size / (1024 * 1024)).toFixed(2)} MB). Review it, then click Save Recording or retake it.`;
        } catch (_error) {
          statusText.textContent = 'Recording finished, but this browser could not prepare the preview or upload. Please try the latest Chrome or Edge.';
        }
        recIndicator.style.display = 'none';
        studioState.innerHTML = '<span class="state-dot ready"></span> RECORDING READY';
        startRecord.disabled = true;
        stopRecord.disabled = true;
      };
      recorder.start(1000);
      recordingStartedAt = Date.now();

      startPromptTimer();

      startRecord.disabled = true;
      stopRecord.disabled = false;
      recIndicator.style.display = 'inline-flex';
      studioState.innerHTML = '<span class="state-dot recording"></span> RECORDING';
      statusText.textContent = `Recording started. Current focus: ${prompts[currentPrompt][0]}.`;
    } catch (error) {
      statusText.textContent = `Could not start recording (${error.name}). Refresh the page and try again.`;
      startRecord.disabled = false;
    }
  });

  stopRecord.addEventListener('click', () => {
    if (recorder && recorder.state !== 'inactive') {

        const seconds = Math.max(
            1,
            Math.round((Date.now() - recordingStartedAt) / 1000)
        );

        stopPromptTimer();
        stopPostureMonitoring();
        stopEyeContactMonitoring();
        stopLightingMonitoring();

        recorder.stop();
        recordingStartedAt = null;

        statusText.textContent =
            `Finishing your ${seconds}-second recording…`;

        stopRecord.disabled = true;
    }
});

  saveRecord.addEventListener('click', async () => {
    if (!recordedFile) return;
    saveRecord.disabled = true;
    saveRecord.textContent = 'Saving…';
    statusText.textContent = 'Saving your recording to the server…';
    const data = new FormData();
    data.append('video', recordedFile);
    try {
      const response = await fetch('/save-recording', { method: 'POST', body: data });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Could not save recording.');
      saveRecord.textContent = '✓ Saved';
      studioState.innerHTML = '<span class="state-dot ready"></span> RECORDING SAVED';
      statusText.textContent = `✓ Recording saved on server: ${result.filename}`;
    } catch (error) {
      console.error('Recording save failed:', error);
      saveRecord.disabled = false;
      saveRecord.textContent = 'Save Recording';
      const url = URL.createObjectURL(recordedFile);
      const link = document.createElement('a');
      link.href = url;
      link.download = recordedFile.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      statusText.textContent = `Server save failed (${error.message}). A copy was downloaded to your computer instead.`;
    }
  });
  
  retakeRecord.addEventListener('click', () => {
    stopPromptTimer();
    multiplePeopleSince = 0;
    singlePersonSince = 0;
    multiplePeopleWarningActive = false;
    updateMultiplePeopleFeedback('Checking people…', 'Ensure only you are visible in the frame.', 'warning', 'WAITING');

    recordingStartedAt = null;
    allPromptsCompleted = false;
    currentPrompt = 0;
    renderPrompt();
    uploadInput.value = '';
    recordedFile = null;
    saveRecord.disabled = true;
    saveRecord.textContent = 'Save Recording';
    if (recordingBlobUrl) {
      URL.revokeObjectURL(recordingBlobUrl);
      recordingBlobUrl = null;
    }
    preview.pause();
    preview.removeAttribute('src');
    preview.load();
    preview.controls = false;
    if (stream && stream.getVideoTracks().some((track) => track.readyState === 'live')) {
      preview.srcObject = stream;
      preview.play().catch(() => {});
      startPostureMonitoring();
      startEyeContactMonitoring();
      startLightingMonitoring();
      startAudioMonitoring(stream);
      statusText.textContent = 'Ready for another take. Start recording when you are ready.';
      startRecord.disabled = false;
      studioState.innerHTML = '<span class="state-dot ready"></span> CAMERA READY';
    } else {
      preview.srcObject = null;
      placeholder.hidden = false;
      startCamera.disabled = false;
      startCamera.innerHTML = '<span>◉</span> Enable camera';
      statusText.textContent = 'Previous take cleared. Enable your camera to record again, or upload a video.';
      startRecord.disabled = true;
      studioState.innerHTML = '<span class="state-dot"></span> CAMERA OFF';
    }
    retakeRecord.disabled = true;
  });

  const uploadFeedback = byId('uploadFeedback');

function showUploadMessage(message, type = 'error') {
    uploadFeedback.textContent = message;
    uploadFeedback.className = 'upload-feedback show';

    if (type === 'success') {
        uploadFeedback.classList.add('success');
    }
}

uploadInput.addEventListener('change', () => {
    const file = uploadInput.files[0];
    stopPostureMonitoring();
    stopEyeContactMonitoring();
    stopLightingMonitoring();
    stopAudioMonitoring();
    uploadFeedback.textContent = '';
    uploadFeedback.className = 'upload-feedback';

    if (!file) return;

    const maxBytes = 100 * 1024 * 1024;

    const allowedTypes = [
        'video/mp4',
        'video/webm',
        'video/quicktime',
        'video/x-m4v'
    ];

    const extension = file.name.split('.').pop().toLowerCase();

    const allowedExtensions = ['mp4', 'webm', 'mov', 'm4v'];

    if (
        !allowedExtensions.includes(extension) &&
        !allowedTypes.includes(file.type)
    ) {
        uploadInput.value = '';

        showUploadMessage(
            'Unsupported file format. Choose MP4, WebM, MOV or M4V.'
        );

        return;
    }

    if (file.size > maxBytes) {
        uploadInput.value = '';

        showUploadMessage(
            `Your video is ${(file.size / (1024 * 1024)).toFixed(2)} MB. Maximum allowed size is 100 MB. Please choose a smaller video.`
        );

        statusText.textContent = 'Video upload rejected: file exceeds 100 MB.';

        return;
    }

    if (recordingBlobUrl) {
        URL.revokeObjectURL(recordingBlobUrl);
    }

    recordingBlobUrl = URL.createObjectURL(file);

    if (stream) {
        stream.getTracks().forEach(track => track.stop());
        stream = null;
    }

    preview.srcObject = null;
    preview.src = recordingBlobUrl;
    preview.controls = true;

    preview.play().catch(() => {});

    placeholder.hidden = true;

    startCamera.disabled = false;
    startCamera.innerHTML = '<span>◉</span> Enable camera';
    startRecord.disabled = true;
    stopRecord.disabled = true;
    retakeRecord.disabled = false;

    studioState.innerHTML =
        '<span class="state-dot ready"></span> VIDEO SELECTED';

    showUploadMessage(
        `✓ ${file.name} selected successfully. ${(file.size / (1024 * 1024)).toFixed(2)} MB`,
        'success'
    );

    statusText.textContent =
        `Selected video: ${file.name}. Preview it before submitting.`;
});

  let reviewSubmissionInProgress = false;
  form.addEventListener('submit', (event) => {
    // Prevent duplicate submissions from either review button, double-clicks,
    // keyboard submission, or a fast repeated tap while the request is starting.
    if (reviewSubmissionInProgress || form.dataset.submitting === 'true') {
      event.preventDefault();
      return;
    }

    if (recorder && recorder.state !== 'inactive') {
      event.preventDefault();
      statusText.textContent = 'Please stop the recording before submitting.';
      return;
    }

    reviewSubmissionInProgress = true;
    form.dataset.submitting = 'true';

    if (roleSelect.value === 'Other' && customRole.value.trim()) {
      roleSelect.options[roleSelect.selectedIndex].value = customRole.value.trim();
    }

    const submitButtons = [byId('submitBtn'), byId('quickReviewBtn')].filter(Boolean);
    submitButtons.forEach((button) => {
      button.disabled = true;
      button.classList.add('is-submitting');
      button.setAttribute('aria-disabled', 'true');
      button.setAttribute('aria-busy', 'true');
      button.innerHTML = '<span class="review-submit-spinner" aria-hidden="true"></span> Review submitted · Processing…';
    });

    statusText.textContent = 'Your review is being generated. Please wait; repeated clicks are disabled.';
    statusText.classList.add('review-processing-status');
    if (stream) stream.getTracks().forEach((track) => track.stop());
    if (recordingBlobUrl) URL.revokeObjectURL(recordingBlobUrl);
  });

  window.addEventListener('beforeunload', () => {
    if (stream) stream.getTracks().forEach((track) => track.stop());
    if (recordingBlobUrl) URL.revokeObjectURL(recordingBlobUrl);
  });

  renderRoadmap();
  renderPrompt();
  setMode('guided');
})();
