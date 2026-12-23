// Train the lightweight VEYLQON AIR intent model from synthetic command examples.
import {writeFileSync} from 'node:fs';
import {airFeatures,airVector} from '../apps/health-mobile/src/air-features.mjs';
const corpus={
  "health.run.start": {
    "en": [
      "could you begin tracking my run",
      "let's start my run now",
      "turn on my running tracker",
      "log this run",
      "track my jog",
      "begin jogging activity",
      "start the gps for my run",
      "record this running session",
      "I want to record my run",
      "start my running workout",
      "can you track my running",
      "begin the run timer",
      "start tracking me while I run",
      "let's go for a run and track it",
      "record my jog now",
      "enable run recording now",
      "start capturing this jogging workout",
      "track the run I'm beginning"
    ],
    "kn": [
      "ನನ್ನ ಓಟದ ಟ್ರ್ಯಾಕಿಂಗ್ ಶುರುಮಾಡು",
      "ನಾನು ಓಡಲು ಶುರು ಮಾಡುತ್ತಿದ್ದೇನೆ ರೆಕಾರ್ಡ್ ಮಾಡು",
      "ಈಗ ಓಟವನ್ನು ದಾಖಲಿಸಲು ಆರಂಭಿಸು",
      "ನನ್ನ ಓಟವನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡು",
      "ಓಟದ ಜಿಪಿಎಸ್ ಚಾಲನೆ ಮಾಡು",
      "ರನ್ನಿಂಗ್ ರೆಕಾರ್ಡಿಂಗ್ ಆರಂಭಿಸು",
      "ನನ್ನ ಜಾಗಿಂಗ್ ದಾಖಲಿಸು",
      "run ಶುರು ಮಾಡು",
      "ನನ್ನ run track ಮಾಡು",
      "ಓಟದ ಟೈಮರ್ ಪ್ರಾರಂಭಿಸು",
      "ಓಟ ರೆಕಾರ್ಡ್ ಮಾಡಲು ಆರಂಭಿಸು",
      "ನಾನು ಓಡಲು ಹೊರಟಿದ್ದೇನೆ ರನ್ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ",
      "ಓಟದ ರೆಕಾರ್ಡಿಂಗ್ ಆನ್ ಮಾಡು"
    ],
    "hi": [
      "मेरी दौड़ ट्रैक करना शुरू करो",
      "अभी दौड़ रिकॉर्ड करना चालू करो",
      "मेरी रनिंग शुरू करके रिकॉर्ड करो",
      "दौड़ने का जीपीएस चालू करो",
      "मेरी जॉगिंग रिकॉर्ड करना शुरू करो",
      "रन का टाइमर शुरू करो",
      "मेरी दौड़ रिकॉर्डिंग चालू करो",
      "मेरा run track करो",
      "रनिंग ट्रैकर शुरू कर दो",
      "मेरी जॉगिंग ट्रैक करो",
      "रनिंग को अभी दर्ज कर लो",
      "दौड़ की रिकॉर्डिंग ऑन कर दीजिए"
    ],
    "mix": [
      "nanna ota record maadu",
      "nanna running track maadu",
      "run tracking shuru maadi",
      "jog start madi",
      "nanna run gps on maadu",
      "mera running track chalu karo",
      "meri daud ka recording shuru karo",
      "jog record karna start kar do",
      "running track kar do abhi",
      "run ka timer chalu karo",
      "nanna running recording start maadu",
      "mera jog track karo",
      "nanna jog start record maadi",
      "meri daud ka gps chalu kar do"
    ]
  },
  "health.run.pause": {
    "en": [
      "hold my run recording",
      "put my workout on pause",
      "pause the tracker for a minute",
      "temporarily stop recording my run",
      "take a break from my running tracker",
      "pause my running session now",
      "can you pause my activity",
      "pause the run timer",
      "put my running recording on hold",
      "pause gps while I rest",
      "suspend tracking the run for a little while",
      "hold the running timer while I catch my breath"
    ],
    "kn": [
      "ನನ್ನ ಓಟಕ್ಕೆ ವಿರಾಮ ಕೊಡು",
      "ಓಟದ ರೆಕಾರ್ಡಿಂಗ್ ಸ್ವಲ್ಪ ನಿಲ್ಲಿಸು",
      "ಓಟದ ಟ್ರ್ಯಾಕಿಂಗ್ ವಿರಾಮಗೊಳಿಸು",
      "ಓಟದ ಟೈಮರ್ ಪಾಸ್ ಮಾಡು",
      "ಈಗ ರನ್ pause ಮಾಡು",
      "ರನ್ನಿಂಗ್ ರೆಕಾರ್ಡಿಂಗ್ ತಾತ್ಕಾಲಿಕವಾಗಿ ನಿಲ್ಲಿಸು",
      "ನನ್ನ run ಅನ್ನು pause ಮಾಡು",
      "ಜಾಗಿಂಗ್ ಟ್ರ್ಯಾಕರ್ ವಿರಾಮಗೊಳಿಸು",
      "ಓಟದ ದಾಖಲೆ ಸ್ವಲ್ಪ ಹೊತ್ತು ವಿರಾಮಗೊಳಿಸಿ",
      "ನನ್ನ ರನ್ ಗೆ ಪಾಜ್ ಕೊಡಿ"
    ],
    "hi": [
      "मेरी दौड़ को विराम दो",
      "मेरी रन रिकॉर्डिंग रोक कर रखो",
      "रनिंग ट्रैकर थोड़ी देर रोक दो",
      "दौड़ का टाइमर पॉज कर दो",
      "मेरी जॉगिंग को पॉज करो",
      "रन की रिकॉर्डिंग कुछ देर रोक दो",
      "मेरा run pause करो",
      "अभी दौड़ की रिकॉर्डिंग विराम दो",
      "मेरी रन का टाइमर पॉज करो",
      "दौड़ का टाइमर पॉज करो",
      "रनिंग का टाइमर पॉज कर दे",
      "रन को रोककर रखो",
      "दौड़ की रिकॉर्डिंग ज़रा पॉज करो",
      "मेरे रन को कुछ पल के लिए विराम दो"
    ],
    "mix": [
      "nanna run swalpa pause maadu",
      "run tracking pause maadi",
      "ota recorder swalpa nilsu",
      "running pause madi",
      "run timer pause maadu",
      "meri daud pause kar do",
      "run ko thodi der rok do",
      "running ka timer pause karo",
      "mera jog pause karo",
      "recording pause karna hai",
      "jog record solpa pause madi",
      "run kuch pal ke liye pause karo"
    ]
  },
  "health.run.resume": {
    "en": [
      "continue tracking my run",
      "carry on recording my workout",
      "restart the paused run timer",
      "unpause my running session",
      "continue the run recording",
      "resume tracking my jog",
      "can you continue recording my run",
      "pick up the paused run",
      "resume my activity now",
      "start tracking my paused run again",
      "resume logging my workout",
      "continue the paused running tracker",
      "resume gps run tracker",
      "resume run tracking please",
      "continue logging my jog",
      "unpause the run",
      "continue tracking this paused workout",
      "resume from the paused running session"
    ],
    "kn": [
      "ನನ್ನ ಓಟದ ರೆಕಾರ್ಡಿಂಗ್ ಮುಂದುವರಿಸು",
      "ಓಟದ ಟ್ರ್ಯಾಕಿಂಗ್ ಮತ್ತೆ ಚಾಲನೆ ಮಾಡು",
      "ವಿರಾಮದ ನಂತರ ಓಟವನ್ನು ದಾಖಲಿಸು",
      "ನನ್ನ run resume ಮಾಡು",
      "ನಿಲ್ಲಿಸಿದ್ದ ರನ್ ಮತ್ತೆ ಮುಂದುವರಿಸು",
      "ಓಟದ ಟೈಮರ್ ಮತ್ತೆ ಚಾಲನೆ ಮಾಡು",
      "ರನ್ನಿಂಗ್ ಮತ್ತೆ resume ಮಾಡು",
      "ಜಾಗಿಂಗ್ ರೆಕಾರ್ಡಿಂಗ್ ಮುಂದುವರಿಸು",
      "ರನ್ ರೆಕಾರ್ಡಿಂಗ್ ಪುನಃ ಆರಂಭಿಸಿ",
      "ಓಟದ ವಿರಾಮದ ನಂತರ ಮುಂದುವರಿಸಿ"
    ],
    "hi": [
      "मेरी रुकी दौड़ फिर जारी करो",
      "दौड़ की रिकॉर्डिंग फिर से चालू करो",
      "रनिंग ट्रैकर फिर शुरू करो",
      "रन का टाइमर फिर चालू कर दो",
      "रुकी हुई जॉगिंग रिकॉर्डिंग जारी करो",
      "मेरा run resume करो",
      "मेरी दौड़ रिकॉर्डिंग जारी रखो",
      "पॉज किया रन फिर चलाओ",
      "रुकी हुई रनिंग फिर शुरू करो",
      "पॉज की दौड़ जारी करो",
      "रुका रन रिज्यूम करो",
      "रुकी रिकॉर्डिंग जारी करो",
      "रुकी हुई दौड़ जारी रखो",
      "रन रिकॉर्डिंग दुबारा शुरू कीजिए"
    ],
    "mix": [
      "nanna run resume maadi",
      "run tracking munduvarisu",
      "pause madida ota continue maadu",
      "run timer matte start maadu",
      "continue nanna run recording",
      "meri recording fir chalu karo",
      "pause wala run resume kar do",
      "mera run fir se track karo",
      "run ko continue karo",
      "paused running firse chalu karo",
      "run tracking resume maadu",
      "nanna run resume madi",
      "mera paused run continue karo",
      "ota munduvarisi please",
      "paused run matte track maadu"
    ]
  },
  "health.coach.open": {
    "en": [
      "take me to my fitness coach",
      "I want to talk with the health coach",
      "launch my running coach",
      "let me speak to my coach",
      "connect me with the coach",
      "show my workout coach",
      "open the training assistant",
      "can I talk to my fitness coach",
      "take me to health coaching",
      "open the coach chat",
      "open the fitness training coach screen"
    ],
    "kn": [
      "ನನ್ನ ಫಿಟ್ನೆಸ್ ಕೋಚ್ ತೆರೆಯಿರಿ",
      "ಆರೋಗ್ಯ ಕೋಚ್ ಜೊತೆ ಮಾತನಾಡಲು ಬಿಡು",
      "ನನ್ನ ತರಬೇತಿ ಕೋಚ್ ತೋರಿಸು",
      "ಕೋಚ್ ಚಾಟ್ ತೆರೆಯಿರಿ",
      "ನನ್ನ ಓಟದ ಕೋಚ್ ಜೊತೆ ಮಾತಾಡಬೇಕು",
      "fitness coach ಓಪನ್ ಮಾಡು",
      "ಆರೋಗ್ಯ ಕೋಚ್ ಗೆ ಕರೆದುಕೊಂಡು ಹೋಗು",
      "ನನ್ನ ಫಿಟ್ನೆಸ್ ಕೋಚ್ ತೆರೆಯಿರಿ"
    ],
    "hi": [
      "मुझे फिटनेस कोच के पास ले चलो",
      "मेरे हेल्थ कोच से बात कराओ",
      "कोच की चैट खोलो",
      "मेरा ट्रेनिंग कोच दिखाओ",
      "फिटनेस कोच को खोल दो",
      "मुझे रनिंग कोच से बात करनी है",
      "health coach खोलो",
      "फिटनेस कोच स्क्रीन खोलिए"
    ],
    "mix": [
      "fitness coach open maadi",
      "nanna running coach jothe matadu",
      "health coach torisu",
      "coach chat open madu",
      "mera fitness coach kholo",
      "health coach se baat karao",
      "training coach ka chat kholo",
      "coach se baat karni hai",
      "health coach screen torisi"
    ]
  },
  "life.plan.open": {
    "en": [
      "help me organize today's schedule",
      "open my day planner",
      "plan the rest of my day",
      "help me schedule my day",
      "take me to daily planning",
      "organize my schedule for today",
      "open the Life OS daily planner",
      "I want to plan today",
      "show me my daily planner",
      "help schedule today in the daily planner"
    ],
    "kn": [
      "ಇಂದಿನ ದಿನಚರಿ ಯೋಜನೆ ತೆರೆಯಿರಿ",
      "ನನ್ನ ದಿನವನ್ನು ಪ್ಲಾನ್ ಮಾಡಲು ಸಹಾಯ ಮಾಡು",
      "ಇಂದಿನ ವೇಳಾಪಟ್ಟಿ ಯೋಜಿಸು",
      "ಡೈಲಿ ಪ್ಲಾನರ್ ತೋರಿಸು",
      "ಇಂದಿನ ಪ್ಲಾನಿಂಗ್ ತೆರೆಯಿರಿ",
      "ನನ್ನ day planner ಓಪನ್ ಮಾಡು",
      "ಇಂದಿನ ಡೈಲಿ ಪ್ಲಾನರ್ ತೆರೆಯಿರಿ"
    ],
    "hi": [
      "आज का प्लानर खोलो",
      "मेरा दिन व्यवस्थित करने में मदद करो",
      "आज की दिनचर्या की योजना बनाओ",
      "मेरा डेली प्लानर दिखाओ",
      "आज का शेड्यूल प्लान करो",
      "मेरा day planner खोलो",
      "आज की दिनचर्या प्लान करिए"
    ],
    "mix": [
      "nanna day plan maadu",
      "daily planner open maadi",
      "ivattina schedule plan madu",
      "today planner torisu",
      "aaj ka day plan kar do",
      "mera daily planner kholo",
      "aaj ka schedule plan karo",
      "ivattu day planner open maadi"
    ]
  },
  "time.now": {
    "en": [
      "what's the time right now",
      "tell me the current time",
      "what time is it currently",
      "could you tell me what time it is",
      "can you tell me the time",
      "what is the local time",
      "tell me the current clock time"
    ],
    "kn": [
      "ಈಗ ಸಮಯ ಎಷ್ಟು ಹೇಳು",
      "ಈಗ ಎಷ್ಟು ಗಂಟೆಯಾಗಿದೆ",
      "ನನಗೆ ಈಗಿನ ಸಮಯ ತಿಳಿಸು",
      "ಈಗ ಟೈಮ್ ಏನಾಗಿದೆ",
      "ಸಮಯ ಎಷ್ಟಾಗಿದೆ",
      "ಈಗಿನ ಸಮಯ ತಿಳಿಸಿ"
    ],
    "hi": [
      "अभी का समय बताओ",
      "अभी कितने बज रहे हैं",
      "मुझे अभी का टाइम बता दो",
      "इस समय कितने बजे हैं",
      "क्या समय हुआ है",
      "वर्तमान समय बता दीजिए"
    ],
    "mix": [
      "eega time eshtu heli",
      "time yenu aagide",
      "abhi time kitna hai batao",
      "abhi kitne baje hue",
      "time bata do abhi",
      "ivaga time eshtu"
    ]
  },
  "reject": {
    "en": [
      "how do I track a run",
      "what happens when I pause recording",
      "what is running",
      "how do I start a workout",
      "can you stop my run and start cycling",
      "don't record my run",
      "I will record a run tomorrow",
      "pause and resume the run",
      "I might start a run later",
      "please start tracking my walk",
      "track my bicycle ride",
      "record swimming now",
      "delete my run recording",
      "how much time did my run take",
      "what is the weather today",
      "what does the fitness coach do",
      "do I need my day planner",
      "record a run when I leave",
      "tell me about photosynthesis",
      "show all my private data",
      "how much is my pace",
      "start a run and pause it",
      "pause my music",
      "start my meditation timer",
      "run the program",
      "run this command",
      "start running tomorrow",
      "what is a health coach",
      "is my run recorded",
      "record voice notes",
      "start recording a video",
      "what is my run time",
      "listen to my running playlist",
      "I like running",
      "I am running",
      "tell me how to resume a run",
      "no need to pause my run",
      "send a message to John",
      "delete my profile",
      "share my map publicly",
      "post my activity",
      "read my messages aloud",
      "reply to my message",
      "show Sarah's private profile",
      "send my location",
      "change my profile picture",
      "play the song while I am running",
      "start tracking this bike trip",
      "I do not want to pause my running activity",
      "what is the history of running",
      "bring up a weather forecast",
      "pause the music I use during my workout",
      "change another athlete profile",
      "send my location to the group",
      "finish the recording and start a new one"
    ],
    "kn": [
      "ಓಟವನ್ನು ರೆಕಾರ್ಡ್ ಮಾಡುವುದು ಹೇಗೆ",
      "ಓಟದ ರೆಕಾರ್ಡಿಂಗ್ ಬೇಡ",
      "ನಾಳೆ ಓಟ ಪ್ರಾರಂಭಿಸು",
      "ನನ್ನ ಸೈಕ್ಲಿಂಗ್ ರೆಕಾರ್ಡ್ ಮಾಡು",
      "ಓಟದ ಸಮಯ ಎಷ್ಟು",
      "ನನ್ನ ಓಟವನ್ನು ಅಳಿಸು",
      "ನಾನು ಓಡಬೇಕೇ",
      "ಓಟ pause ಮತ್ತು resume ಮಾಡು",
      "ಓಟದ ಕೋಚ್ ಎಂದರೇನು",
      "ಇಂದಿನ ಹವಾಮಾನ ಹೇಗಿದೆ",
      "ನನ್ನ ಓಟವನ್ನು ರೆಕಾರ್ಡ್ ಮಾಡಬೇಡಿ ದಯವಿಟ್ಟು",
      "ಓಟದ ವಿಡಿಯೋ ಮಾಡು",
      "ನನ್ನ ಮೆಸೇಜ್ ಬದಲಾಯಿಸು"
    ],
    "hi": [
      "दौड़ कैसे शुरू करें",
      "मेरी दौड़ रिकॉर्ड मत करो",
      "कल दौड़ शुरू करो",
      "मेरी साइकिलिंग रिकॉर्ड करो",
      "दौड़ का समय कितना था",
      "मेरी दौड़ मिटा दो",
      "दौड़ को पॉज और रिज्यूम करो",
      "फिटनेस कोच क्या है",
      "आज का मौसम कैसा है",
      "मेरा रन अभी मत रिकॉर्ड करो",
      "दौड़ का गाना चालू करो",
      "किसी और की प्रोफाइल खोलो"
    ],
    "mix": [
      "run record maadbeda",
      "run hege record maadodu",
      "naale run start maadu",
      "cycling record maadu",
      "run pause mattu resume maadi",
      "mera run record mat karo",
      "run kaise record kare",
      "kal run shuru karo",
      "cycle track karo",
      "run pause aur resume kar do",
      "nanna run record beda guru",
      "running music chalu karo",
      "profile photo badal do"
    ]
  },
  "health.map.open": {
    "en": [
      "open the running map",
      "show me my map",
      "take me to the map screen",
      "show the route map",
      "launch the maps page",
      "go to the map",
      "display the map tab",
      "launch the route map screen"
    ],
    "kn": [
      "ನಕ್ಷೆ ತೆರೆಯಿರಿ",
      "ನನ್ನ ಮಾರ್ಗದ ನಕ್ಷೆ ತೋರಿಸು",
      "ಮ್ಯಾಪ್ ಓಪನ್ ಮಾಡು",
      "ನಕ್ಷೆ ಪುಟಕ್ಕೆ ಹೋಗು",
      "ನನ್ನ ನಕ್ಷೆಯನ್ನು ಓಪನ್ ಮಾಡಿ"
    ],
    "hi": [
      "मेरा नक्शा खोलो",
      "रूट का मैप दिखाओ",
      "मैप स्क्रीन खोलो",
      "मुझे मैप पर ले जाओ",
      "मानचित्र वाला टैब खोलो"
    ],
    "mix": [
      "map open maadi",
      "nanna map torisu",
      "map ge hogu",
      "mera map kholo",
      "route map dikhao",
      "map tab khol dijiye"
    ]
  },
  "health.history.open": {
    "en": [
      "open my activity history",
      "show my run history",
      "where are my recorded workouts",
      "show my previous workouts",
      "go to activity history",
      "show completed activities",
      "show all completed workouts",
      "bring up my activity log"
    ],
    "kn": [
      "ನನ್ನ ಓಟದ ಇತಿಹಾಸ ತೋರಿಸು",
      "ಆಕ್ಟಿವಿಟಿ ಹಿಸ್ಟರಿ ಓಪನ್ ಮಾಡು",
      "ಹಿಂದಿನ ಓಟಗಳನ್ನು ತೋರಿಸು",
      "ನನ್ನ ಚಟುವಟಿಕೆ ಇತಿಹಾಸ ತೆರೆಯಿರಿ",
      "ಚಟುವಟಿಕೆಯ ಇತಿಹಾಸ ತೆರೆಯಿರಿ"
    ],
    "hi": [
      "मेरी दौड़ का इतिहास दिखाओ",
      "मेरी एक्टिविटी हिस्ट्री खोलो",
      "पुराने वर्कआउट दिखाओ",
      "मेरी गतिविधियों का इतिहास खोलो",
      "गतिविधि इतिहास दिखाइए"
    ],
    "mix": [
      "nanna activity history torisu",
      "run history open maadi",
      "mera activity history kholo",
      "purane workouts dikhao",
      "activity history ge hogu",
      "purane runs wali history dikhao"
    ]
  },
  "health.feed.open": {
    "en": [
      "open my social feed",
      "show the activity feed",
      "take me to my feed",
      "show me the following feed",
      "go to feed",
      "open social posts",
      "display the feed tab",
      "launch the feed view"
    ],
    "kn": [
      "ನನ್ನ ಫೀಡ್ ತೋರಿಸು",
      "ಸೋಶಿಯಲ್ ಫೀಡ್ ತೆರೆಯಿರಿ",
      "ಫೀಡ್ ಕಡೆಗೆ ಹೋಗು",
      "ಫೀಡ್ ಓಪನ್ ಮಾಡು",
      "ಫೀಡ್ ಸ್ಕ್ರೀನ್ ತೋರಿಸಿರಿ"
    ],
    "hi": [
      "मेरा सोशल फीड खोलो",
      "एक्टिविटी फीड दिखाओ",
      "फीड पर ले चलो",
      "सोशल पोस्ट दिखाओ",
      "फीड टैब खोल दीजिए"
    ],
    "mix": [
      "social feed open maadi",
      "feed ge hogu",
      "nanna feed torisu",
      "mera social feed kholo",
      "activity feed dikhao",
      "feed page torisi"
    ]
  },
  "health.progress.open": {
    "en": [
      "show my progress",
      "open the progress dashboard",
      "go to my progress screen",
      "show my training progress",
      "take me to progress",
      "open my workout statistics",
      "display my running stats",
      "bring up the fitness analytics tab"
    ],
    "kn": [
      "ನನ್ನ ಪ್ರಗತಿ ತೋರಿಸು",
      "ಪ್ರಗತಿ ಪುಟ ತೆರೆಯಿರಿ",
      "ಪ್ರೋಗ್ರೆಸ್ ಓಪನ್ ಮಾಡು",
      "ನನ್ನ ತರಬೇತಿ ಪ್ರಗತಿ ತೋರಿಸು",
      "ನನ್ನ ಪ್ರೋಗ್ರೆಸ್ ತೋರಿಸಿರಿ"
    ],
    "hi": [
      "मेरी प्रगति दिखाओ",
      "प्रोग्रेस स्क्रीन खोलो",
      "ट्रेनिंग प्रोग्रेस दिखाओ",
      "मेरा प्रोग्रेस डैशबोर्ड खोलो",
      "मेरी प्रोग्रेस का टैब खोलिए"
    ],
    "mix": [
      "nanna progress torisu",
      "progress page open maadi",
      "mera progress dikhao",
      "progress kholo",
      "training progress ge hogu",
      "training stats torisi"
    ]
  },
  "health.messages.open": {
    "en": [
      "open my messages",
      "show my inbox",
      "take me to direct messages",
      "go to message inbox",
      "open my conversations",
      "show the messages screen",
      "display the message inbox tab",
      "launch the messages section"
    ],
    "kn": [
      "ನನ್ನ ಸಂದೇಶಗಳನ್ನು ತೋರಿಸು",
      "ಇನ್ಬಾಕ್ಸ್ ತೆರೆಯಿರಿ",
      "ಮೆಸೇಜ್ ಓಪನ್ ಮಾಡು",
      "ನನ್ನ ಸಂದೇಶ ಪುಟ ತೆರೆಯಿರಿ",
      "ಮೆಸೇಜ್ ಸ್ಕ್ರೀನ್ ತೆರೆಯಿರಿ"
    ],
    "hi": [
      "मेरे संदेश खोलो",
      "मेरा इनबॉक्स दिखाओ",
      "मैसेज स्क्रीन पर ले जाओ",
      "मेरे डायरेक्ट मैसेज खोलो",
      "मैसेज टैब खोलिए"
    ],
    "mix": [
      "messages open maadi",
      "nanna inbox torisu",
      "messages ge hogu",
      "mere messages kholo",
      "mera inbox dikhao",
      "inbox screen torisi"
    ]
  },
  "health.profile.open": {
    "en": [
      "take me to my profile",
      "open my health profile",
      "show my profile page",
      "go to profile",
      "show my athlete profile",
      "open my account profile",
      "display my own profile screen",
      "launch the personal profile tab"
    ],
    "kn": [
      "ನನ್ನ ಪ್ರೊಫೈಲ್ ತೋರಿಸು",
      "ಪ್ರೊಫೈಲ್ ತೆರೆಯಿರಿ",
      "ಪ್ರೊಫೈಲ್ ಪುಟಕ್ಕೆ ಹೋಗು",
      "ನನ್ನ ಪ್ರೊಫೈಲ್ ಓಪನ್ ಮಾಡು",
      "ನನ್ನ ಪ್ರೊಫೈಲ್ ಸ್ಕ್ರೀನ್ ತೆರೆಯಿರಿ"
    ],
    "hi": [
      "मेरा प्रोफाइल खोलो",
      "मेरी प्रोफाइल दिखाओ",
      "प्रोफाइल पेज पर ले जाओ",
      "मेरा खिलाड़ी प्रोफाइल खोलो",
      "मेरा प्रोफ़ाइल टैब खोलिए"
    ],
    "mix": [
      "nanna profile torisu",
      "profile open maadi",
      "profile ge hogu",
      "mera profile kholo",
      "meri profile dikhao",
      "profile screen torisi"
    ]
  },
  "health.run.finish": {
    "en": [
      "finish recording my run",
      "end this running session",
      "finish my run",
      "stop the running workout",
      "finish my jog",
      "complete my run recording",
      "end my run tracker",
      "review my finished run",
      "stop recording this run",
      "finish capturing my jogging workout",
      "end the active run timer"
    ],
    "kn": [
      "ನನ್ನ ಓಟ ಮುಗಿಸು",
      "ಓಟದ ರೆಕಾರ್ಡಿಂಗ್ ಮುಗಿಸು",
      "ನನ್ನ ರನ್ ಮುಕ್ತಾಯ ಮಾಡು",
      "ಓಟದ ಟ್ರ್ಯಾಕಿಂಗ್ ಮುಗಿಸು",
      "ಈಗ ರನ್ finish ಮಾಡು",
      "ಈಗ ರನ್ ಮುಕ್ತಾಯಗೊಳಿಸಿ",
      "ಓಟದ ರೆಕಾರ್ಡಿಂಗ್ ಕೊನೆ ಮಾಡಿ"
    ],
    "hi": [
      "मेरी दौड़ खत्म करो",
      "मेरे रन की रिकॉर्डिंग समाप्त करो",
      "दौड़ की रिकॉर्डिंग खत्म करो",
      "मेरा रन पूरा करो",
      "रनिंग ट्रैकर बंद करो",
      "रनिंग की रिकॉर्डिंग पूरी करिए",
      "दौड़ का ट्रैकर बंद कीजिए"
    ],
    "mix": [
      "nanna run finish maadi",
      "ota finish maadu",
      "run recording end maadi",
      "mera run finish karo",
      "meri daud khatam karo",
      "run recording band karo",
      "nanna run tracker off madu",
      "daud ka track khatam karna"
    ]
  }
};
const rows=Object.entries(corpus).flatMap(([action,langs])=>Object.entries(langs).flatMap(([lang,examples])=>examples.map(text=>({action,lang,text}))));
const df=Object.create(null);for(const {text} of rows)for(const key of Object.keys(airFeatures(text)))df[key]=(df[key]||0)+1;
const idf=Object.fromEntries(Object.entries(df).map(([key,n])=>[key,Math.log((1+rows.length)/(1+n))+1]));
const templates=[];for(const [action,langs] of Object.entries(corpus))for(const [lang,examples] of Object.entries(langs)){
 const prototype=Object.create(null);for(const text of examples)for(const [k,v] of Object.entries(airVector(text,idf).vector))prototype[k]=(prototype[k]||0)+v;
 const norm=Math.sqrt(Object.values(prototype).reduce((n,v)=>n+v*v,0));for(const k of Object.keys(prototype))prototype[k]/=norm;
 templates.push({action,lang,prototype:Object.fromEntries(Object.entries(prototype).map(([k,v])=>[k,+v.toFixed(5)]))});
}
const model={version:'AIR-Intent-2',examples:rows.length,idf:Object.fromEntries(Object.entries(idf).map(([k,v])=>[k,+v.toFixed(5)])),templates};
writeFileSync(new URL('../apps/health-mobile/src/air-model-data.mjs',import.meta.url),'// Generated by scripts/train-air-intent.mjs; deterministic supervised fit.\nexport default '+JSON.stringify(model)+';\n');
console.log('Trained',model.version,model.examples,'examples',templates.length,'class-language centroids');
