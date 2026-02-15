import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Line } from 'react-chartjs-2';
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    Title,
    Tooltip,
    Legend
} from 'chart.js';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, setDoc, getDoc, onSnapshot, updateDoc, serverTimestamp, deleteDoc, collection, query, orderBy, limit, getDocs } from 'firebase/firestore';

// --- Firebase Configuration ---
const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
};

// --- Chart.js Registration ---
ChartJS.register(
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    Title,
    Tooltip,
    Legend
);


// --- Helper Functions & Data ---

const paragraphs = {
    beginner: [
        "The quick brown fox jumps over the lazy dog. This sentence contains all the letters of the alphabet. A journey of a thousand miles begins with a single step. To be or not to be, that is the question.",
        "Success is not final, failure is not fatal: it is the courage to continue that counts. The only way to do great work is to love what you do. If you can dream it, you can achieve it."
    ],
    advanced: [
        "Juxtaposing sublime tranquility with tumultuous cacophony, the paradoxical symphony of existence perpetually bewilders philosophers. Ephemeral moments of profound epiphany are frequently overshadowed by quotidian anxieties and existential trepidation.",
        "The ubiquitous proliferation of sophisticated cryptographic algorithms underscores the paramount importance of digital sovereignty in an increasingly interconnected global landscape. Vulnerabilities often emerge from sociological engineering."
    ]
};

const getRandomParagraph = (difficulty) => {
    const availableParagraphs = paragraphs[difficulty] || paragraphs.beginner;
    return availableParagraphs[Math.floor(Math.random() * availableParagraphs.length)];
};


// --- Theme Definitions ---
const themes = {
    light: {
        name: 'light',
        bg: 'bg-gray-100',
        text: 'text-gray-800',
        highlight: 'bg-gray-200',
        primary: 'text-blue-600',
        correct: 'text-green-600',
        incorrect: 'text-red-600',
        caret: 'border-blue-600',
        button: 'bg-blue-500 hover:bg-blue-600 text-white',
        panel: 'bg-white',
        input: 'bg-gray-200 text-gray-800 border-gray-300'
    },
    dark: {
        name: 'dark',
        bg: 'bg-gray-900',
        text: 'text-gray-200',
        highlight: 'bg-gray-800',
        primary: 'text-teal-400',
        correct: 'text-green-400',
        incorrect: 'text-red-400',
        caret: 'border-teal-400',
        button: 'bg-teal-500 hover:bg-teal-600 text-white',
        panel: 'bg-gray-800',
        input: 'bg-gray-700 text-gray-200 border-gray-600'
    },
    hacker: {
        name: 'hacker',
        bg: 'bg-black',
        text: 'text-green-400',
        highlight: 'bg-gray-900',
        primary: 'text-green-300 [text-shadow:0_0_4px_#39FF14]',
        correct: 'text-lime-400',
        incorrect: 'text-red-500 [text-shadow:0_0_4px_#ff0000]',
        caret: 'border-lime-400',
        button: 'bg-green-700 hover:bg-green-600 text-black border border-green-400 shadow-[0_0_8px_rgba(57,255,20,0.5)]',
        panel: 'bg-gray-900 border border-green-700 shadow-[0_0_12px_rgba(57,255,20,0.3)]',
        input: 'bg-gray-900 text-green-400 border-green-500'
    }
};

// --- Main App Component ---

export default function App() {
    const [firebase, setFirebase] = useState(null);
    const [user, setUser] = useState(null);
    const [mode, setMode] = useState('menu'); 
    const [gameId, setGameId] = useState(null);
    const [authError, setAuthError] = useState(null);
    const [theme, setTheme] = useState(themes.dark);
    const [isSoundEnabled, setIsSoundEnabled] = useState(false);
    const audioContextRef = useRef(null);

    const changeTheme = (themeName) => {
        const newTheme = themes[themeName] || themes.dark;
        setTheme(newTheme);
        localStorage.setItem('typeMasterTheme', themeName);
    };
    
    const toggleSound = () => {
        const newState = !isSoundEnabled;
        setIsSoundEnabled(newState);
        localStorage.setItem('typeMasterSoundEnabled', JSON.stringify(newState));
        if (newState && !audioContextRef.current) {
            audioContextRef.current = new (window.AudioContext || window.webkitAudioContext)();
        }
    };

    const playKeySound = useCallback(() => {
        if (!isSoundEnabled || !audioContextRef.current) return;
        try {
            const audioCtx = audioContextRef.current;
            const oscillator = audioCtx.createOscillator();
            const gainNode = audioCtx.createGain();
            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(1200, audioCtx.currentTime);
            gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.05);
            oscillator.connect(gainNode);
            gainNode.connect(audioCtx.destination);
            oscillator.start(audioCtx.currentTime);
            oscillator.stop(audioCtx.currentTime + 0.05);
        } catch (e) {
            console.error("Could not play sound:", e);
        }
    }, [isSoundEnabled]);

    useEffect(() => {
        const storedThemeName = localStorage.getItem('typeMasterTheme') || 'dark';
        setTheme(themes[storedThemeName]);
        
        const storedSoundPref = localStorage.getItem('typeMasterSoundEnabled');
        if (storedSoundPref) setIsSoundEnabled(JSON.parse(storedSoundPref));
        
        try {
            const app = initializeApp(firebaseConfig);
            const auth = getAuth(app);
            const db = getFirestore(app);
            setFirebase({ app, auth, db });

            signInAnonymously(auth).catch(error => {
                console.error("Anonymous sign-in failed:", error);
                setAuthError(error);
            });

            const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
                if (currentUser) {
                    setUser(currentUser);
                    setAuthError(null);
                } else {
                    setUser(null);
                }
            });
            return () => unsubscribe();
        } catch (error) {
            console.error("Firebase initialization failed:", error);
            setAuthError(error);
        }
    }, []);

    useEffect(() => {
        document.body.className = theme.bg;
        if (theme.name === 'hacker') {
            document.documentElement.style.fontFamily = "'Fira Code', monospace";
        } else {
            document.documentElement.style.fontFamily = "'Inter', sans-serif";
        }
    }, [theme]);

    if (authError && mode !== 'single') {
         return (
            <div className={`${theme.bg} ${theme.text} min-h-screen flex flex-col items-center justify-center p-8 text-center`}>
                <h1 className="text-3xl font-bold text-red-500 mb-4">Connection Error</h1>
                <p className="max-w-md mb-6">Could not connect to multiplayer services.</p>
                <p className="max-w-md mb-8 text-sm text-gray-400">Error: {authError.message}</p>
                <button onClick={() => { setMode('single'); setAuthError(null); }} className={`w-64 py-4 text-xl font-bold rounded ${theme.button} transition-transform transform hover:scale-105`}>
                    Play Single Player
                </button>
            </div>
        );
    }

    if (!firebase || (!user && !authError)) {
        return <div className={`${theme.bg} ${theme.text} min-h-screen flex items-center justify-center`}>Connecting to TypeMaster...</div>;
    }

    const mainContent = () => {
        switch (mode) {
            case 'single':
                return <SinglePlayer setMode={setMode} currentTheme={theme} playKeySound={playKeySound} />;
            case 'multi-lobby':
                return <MultiplayerLobby user={user} db={firebase.db} setMode={setMode} setGameId={setGameId} currentTheme={theme} />;
            case 'multi-game':
                return <MultiplayerGame user={user} db={firebase.db} gameId={gameId} setMode={setMode} currentTheme={theme} playKeySound={playKeySound} />;
            case 'leaderboard':
                return <Leaderboard db={firebase.db} setMode={setMode} currentTheme={theme} />;
            case 'menu':
            default:
                return (
                    <div className="text-center">
                        <h1 className={`text-6xl font-bold ${theme.primary} mb-12`}>TypeMaster</h1>
                        <div className="space-y-6">
                            <button onClick={() => setMode('single')} className={`w-64 py-4 text-xl font-bold rounded ${theme.button} transition-transform transform hover:scale-105`}>
                                Single Player
                            </button>
                            <button onClick={() => setMode('multi-lobby')} className={`w-64 py-4 text-xl font-bold rounded ${theme.button} transition-transform transform hover:scale-105`}>
                                Multiplayer
                            </button>
                             <button onClick={() => setMode('leaderboard')} className={`w-64 py-4 text-xl font-bold rounded ${theme.button} transition-transform transform hover:scale-105`}>
                                Leaderboard
                            </button>
                        </div>
                    </div>
                );
        }
    };

    return (
        <div className={`${theme.bg} ${theme.text} min-h-screen p-4 sm:p-8`}>
            <header className="absolute top-4 right-4 flex items-center space-x-2 z-10">
                <button onClick={toggleSound} className={`px-2 py-1 rounded-md text-xl ${isSoundEnabled ? theme.button : theme.highlight}`}>
                    {isSoundEnabled ? '🔊' : '🔇'}
                </button>
                <button onClick={() => changeTheme('light')} className={`px-2 py-1 rounded-md text-xs ${theme.name === 'light' ? 'bg-blue-500 text-white' : 'bg-gray-300'}`}>☀️</button>
                <button onClick={() => changeTheme('dark')} className={`px-2 py-1 rounded-md text-xs ${theme.name === 'dark' ? 'bg-teal-500 text-white' : 'bg-gray-700 text-gray-200'}`}>🌑</button>
                <button onClick={() => changeTheme('hacker')} className={`px-2 py-1 rounded-md text-xs ${theme.name === 'hacker' ? 'bg-green-600 text-black' : 'bg-gray-700 text-gray-200'}`}>💚</button>
            </header>
            <div className="flex items-center justify-center min-h-[90vh]">
                {mainContent()}
            </div>
            {user && <p className="absolute bottom-4 right-4 text-xs text-gray-500">UID: {user.uid}</p>}
        </div>
    );
}

// --- Multiplayer Lobby Component ---
function MultiplayerLobby({ user, db, setMode, setGameId, currentTheme }) {
    const [joinId, setJoinId] = useState('');
    const [error, setError] = useState('');
    const [isCreating, setIsCreating] = useState(false);
    const [isJoining, setIsJoining] = useState(false);
    const [showErrorModal, setShowErrorModal] = useState(false);

    const createGame = async () => {
        setIsCreating(true);
        setError('');
        try {
            const newGameId = Math.random().toString(36).substring(2, 8).toUpperCase();
            const gameRef = doc(db, 'games', newGameId);
            const playerInfo = {
                [user.uid]: { progress: 0, wpm: 0, accuracy: 0, isHost: true, name: `Player ${Math.floor(Math.random() * 1000)}` }
            };
            await setDoc(gameRef, { text: getRandomParagraph('beginner'), status: 'waiting', players: playerInfo, createdAt: serverTimestamp() });
            setGameId(newGameId);
            setMode('multi-game');
        } catch (err) {
            console.error("Error creating game:", err);
            setError(`Failed to create game. This is likely due to Firestore Security Rules. Please ensure they are configured to allow writes. Error: ${err.message}`);
            setShowErrorModal(true);
        } finally {
            setIsCreating(false);
        }
    };

    const joinGame = async () => {
        if (!joinId) return;
        setIsJoining(true);
        setError('');
        try {
            const gameRef = doc(db, 'games', joinId.toUpperCase());
            const gameSnap = await getDoc(gameRef);

            if (gameSnap.exists()) {
                const gameData = gameSnap.data();
                if (Object.keys(gameData.players).length >= 4) { setError('Game room is full.'); return; }
                if(gameData.status !== 'waiting') { setError('Game has already started.'); return; }
                const newPlayerInfo = { progress: 0, wpm: 0, accuracy: 0, isHost: false, name: `Player ${Math.floor(Math.random() * 1000)}` };
                await updateDoc(gameRef, { [`players.${user.uid}`]: newPlayerInfo });
                setGameId(joinId.toUpperCase());
                setMode('multi-game');
            } else {
                setError('Game not found.');
            }
        } catch(err) {
            console.error("Error joining game:", err);
            setError(`Failed to join game. Please try again. Error: ${err.message}`);
            setShowErrorModal(true);
        } finally {
            setIsJoining(false);
        }
    };

    return (
        <>
            <div className="w-full max-w-md text-center">
                <button onClick={() => setMode('menu')} className="absolute top-8 left-8 text-teal-400 hover:text-teal-300">&larr; Back to Menu</button>
                <h2 className="text-4xl font-bold mb-8">Multiplayer</h2>
                <div className="space-y-6">
                    <button onClick={createGame} disabled={isCreating || isJoining} className={`w-64 py-4 text-xl font-bold rounded ${currentTheme.button} disabled:opacity-50`}>
                        {isCreating ? 'Creating...' : 'Create Game'}
                    </button>
                    <div className="flex items-center space-x-4"><hr className="w-full border-gray-600" /><span className="text-gray-400">OR</span><hr className="w-full border-gray-600" /></div>
                    <div className="space-y-2">
                        <input type="text" value={joinId} onChange={(e) => setJoinId(e.target.value.toUpperCase())} placeholder="Enter Game ID" className={`w-64 p-3 text-center rounded ${currentTheme.input} border-2 border-gray-600 focus:border-teal-400 outline-none uppercase`} />
                        <button onClick={joinGame} disabled={isJoining || isCreating} className={`w-64 py-3 text-lg font-bold rounded ${currentTheme.button} disabled:opacity-50`}>
                            {isJoining ? 'Joining...' : 'Join Game'}
                        </button>
                        {error && !showErrorModal && <p className="text-red-500 mt-2">{error}</p>}
                    </div>
                </div>
            </div>
            {showErrorModal && (
                <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50">
                    <div className={`${currentTheme.panel} rounded-lg p-8 shadow-xl max-w-md w-full text-left`}>
                        <h3 className="text-xl font-bold text-red-500 mb-4">Multiplayer Error</h3>
                        <p className={`${currentTheme.text} opacity-90 mb-2`}>
                            The operation failed. This is often caused by database security rules.
                        </p>
                        <p className={`${currentTheme.text} opacity-70 mb-6 text-sm`}>
                            <strong>Error Details:</strong> {error}
                        </p>
                        <div className="flex justify-end">
                            <button onClick={() => setShowErrorModal(false)} className={`px-4 py-2 rounded font-bold ${currentTheme.button}`}>
                                OK
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

// --- Multiplayer Game Component ---
async function updateLeaderboard(db, user, finalWpm, playerName) {
    if (!user || finalWpm === 0) return;

    const leaderboardRef = doc(db, 'leaderboard', user.uid);
    const docSnap = await getDoc(leaderboardRef);

    if (!docSnap.exists() || docSnap.data().wpm < finalWpm) {
        await setDoc(leaderboardRef, {
            wpm: finalWpm,
            name: playerName,
            timestamp: serverTimestamp()
        });
    }
}

function MultiplayerGame({ user, db, gameId, setMode, currentTheme, playKeySound }) {
    const [gameData, setGameData] = useState(null);
    const [userInput, setUserInput] = useState('');
    const inputRef = useRef(null);
    const startTimeRef = useRef(null);
    const finalWpmRef = useRef(0);

    useEffect(() => {
        const gameRef = doc(db, 'games', gameId);
        const unsubscribe = onSnapshot(gameRef, (docSnap) => {
            if (docSnap.exists()) {
                const data = docSnap.data();
                setGameData(data);
                if (data.status === 'in-progress' && !startTimeRef.current) startTimeRef.current = Date.now();
                if (data.status === 'finished') {
                    const myPlayer = data.players[user.uid];
                    if (myPlayer && finalWpmRef.current > 0) {
                        updateLeaderboard(db, user, finalWpmRef.current, myPlayer.name);
                    }
                }
            } else {
                setMode('multi-lobby');
            }
        });
        return () => unsubscribe();
    }, [gameId, setMode, db, user]);
    
    const handleInputChange = (e) => {
        if (gameData?.status !== 'in-progress') return;
        playKeySound();
        const { value } = e.target;
        const { text } = gameData;
        setUserInput(value);
        let correctChars = 0;
        for (let i = 0; i < value.length; i++) {
            if (value[i] === text[i]) {
                correctChars++;
            } else {
                break;
            }
        }

        const progress = (correctChars / text.length) * 100;
        const timeElapsed = (Date.now() - startTimeRef.current) / 60000;
        const wpm = timeElapsed > 0 ? Math.round((correctChars / 5) / timeElapsed) : 0;
        finalWpmRef.current = wpm;

        const playerUpdate = { 
            [`players.${user.uid}.progress`]: progress, 
            [`players.${user.uid}.wpm`]: wpm 
        };
        updateDoc(doc(db, 'games', gameId), playerUpdate);
        if (value === text) {
            updateDoc(doc(db, 'games', gameId), { status: 'finished' });
        }
    };
    
    const startGame = () => updateDoc(doc(db, 'games', gameId), { status: 'in-progress' });

    const leaveGame = async () => {
        const gameRef = doc(db, 'games', gameId);
        if (gameData?.players) {
            const newPlayers = { ...gameData.players };
            delete newPlayers[user.uid];
            if (Object.keys(newPlayers).length === 0) {
                await deleteDoc(gameRef);
            } else {
                if (gameData.players[user.uid]?.isHost) {
                    const newHostId = Object.keys(newPlayers)[0];
                    if(newHostId) newPlayers[newHostId].isHost = true;
                }
                await updateDoc(gameRef, { players: newPlayers });
            }
        }
        setMode('menu');
    };

    if (!gameData) return <div className="text-center">Loading Game...</div>;

    const { text, status, players } = gameData;
    const isHost = players[user.uid]?.isHost;
    const sortedPlayers = Object.entries(players).sort(([, a], [, b]) => b.progress - a.progress);

    return (
        <div className="w-full max-w-4xl">
            <button onClick={leaveGame} className="absolute top-8 left-8 text-teal-400 hover:text-teal-300">&larr; Leave Game</button>
            <h2 className="text-2xl font-bold text-center mb-2">Game ID: <span className={currentTheme.primary}>{gameId}</span></h2>
            
            {status === 'waiting' && (
                <div className="text-center">
                    <p className="text-xl mb-4">Waiting for players... Share the Game ID to invite.</p>
                    {isHost && Object.keys(players).length > 1 && <button onClick={startGame} className={`px-8 py-3 text-xl font-bold rounded ${currentTheme.button}`}>Start Game</button>}
                    {isHost && Object.keys(players).length === 1 && <p className="text-gray-400">Waiting for at least one more player to join.</p>}
                </div>
            )}

            <div className="my-8 space-y-4">
                {sortedPlayers.map(([uid, data]) => (
                    <div key={uid}>
                        <p className="mb-1 flex justify-between"><span>{data.name} {uid === user.uid && "(You)"}</span><span className={`font-bold ${currentTheme.primary}`}>{data.wpm || 0} WPM</span></p>
                        <div className="w-full bg-gray-700 rounded-full h-6"><div className={`bg-teal-500 h-6 rounded-full text-center text-white font-bold transition-all duration-500`} style={{ width: `${data.progress || 0}%` }}>{Math.round(data.progress || 0)}%</div></div>
                    </div>
                ))}
            </div>

            {(status === 'in-progress' || status === 'finished') && (
                 <div className="relative" onClick={() => inputRef.current?.focus()}>
                    <div className={`text-2xl font-mono p-4 rounded-md ${currentTheme.highlight} leading-relaxed tracking-wider select-none`}>
                        {text.split('').map((char, index) => {
                            let colorClass = currentTheme.text;
                            if (index < userInput.length) colorClass = char === userInput[index] ? currentTheme.correct : currentTheme.incorrect;
                            return <span key={index} className={colorClass}>{char}</span>;
                        })}
                    </div>
                    <input ref={inputRef} type="text" value={userInput} onChange={handleInputChange} className="absolute top-0 left-0 w-full h-full opacity-0 cursor-text" autoFocus disabled={status === 'finished'} />
                </div>
            )}
            
            {status === 'finished' && (
                <div className="text-center mt-8">
                    <h2 className={`text-4xl font-bold ${currentTheme.primary}`}>Race Finished!</h2>
                    <h3 className="text-2xl mt-2">Winner: {sortedPlayers[0][1].name}</h3>
                    <button onClick={leaveGame} className={`mt-6 px-8 py-3 text-xl font-bold rounded ${currentTheme.button}`}>Back to Lobby</button>
                </div>
            )}
        </div>
    );
}

// --- Single Player Component ---
function SinglePlayer({ setMode, currentTheme, playKeySound }) {
    const [text, setText] = useState('');
    const [userInput, setUserInput] = useState('');
    const [timer, setTimer] = useState(60);
    const [isActive, setIsActive] = useState(false);
    const [isFinished, setIsFinished] = useState(false);
    const [wpm, setWpm] = useState(0);
    const [accuracy, setAccuracy] = useState(0);
    const [timeSetting, setTimeSetting] = useState(60);
    const [difficulty, setDifficulty] = useState('beginner');
    const [isCustomTimeActive, setIsCustomTimeActive] = useState(false);
    const [showCustomTextModal, setShowCustomTextModal] = useState(false);
    const [showClearConfirm, setShowClearConfirm] = useState(false);
    const [customText, setCustomText] = useState('');
    const [sessionHistory, setSessionHistory] = useState([]);
    const [mistakeStats, setMistakeStats] = useState({});
    const [chartFilter, setChartFilter] = useState('all');
    
    const inputRef = useRef(null);
    const timeElapsed = useRef(0);

    useEffect(() => {
        const storedHistory = localStorage.getItem('typeMasterSinglePlayerHistory');
        if (storedHistory) setSessionHistory(JSON.parse(storedHistory));
        const storedMistakes = localStorage.getItem('typeMasterMistakeStats');
        if (storedMistakes) setMistakeStats(JSON.parse(storedMistakes));
    }, []);

    const resetTest = useCallback((newText) => {
        setIsActive(false);
        setIsFinished(false);
        setText(newText || getRandomParagraph(difficulty));
        setUserInput('');
        setTimer(timeSetting);
        timeElapsed.current = 0;
        inputRef.current?.focus();
    }, [difficulty, timeSetting]);

    useEffect(() => {
        if (!isFinished) resetTest();
    }, [difficulty, timeSetting]);

    useEffect(() => {
        let interval;
        if (isActive && timer > 0) {
            interval = setInterval(() => {
                setTimer((prev) => prev - 1);
                timeElapsed.current += 1;
            }, 1000);
        } else if (timer === 0 && isActive) {
            setIsActive(false);
            setIsFinished(true);
            calculateResults();
        }
        return () => clearInterval(interval);
    }, [isActive, timer]);

    const calculateResults = useCallback(() => {
        if (timeElapsed.current === 0) return;
        const typedChars = userInput.length;
        let correctChars = 0;
        const newMistakes = { ...mistakeStats };

        for (let i = 0; i < typedChars; i++) {
            const correctChar = text[i];
            const typedChar = userInput[i];
            if (correctChar === typedChar) {
                correctChars++;
            } else {
                const charToIncrement = correctChar.toLowerCase();
                newMistakes[charToIncrement] = (newMistakes[charToIncrement] || 0) + 1;
            }
        }
        
        setMistakeStats(newMistakes);
        localStorage.setItem('typeMasterMistakeStats', JSON.stringify(newMistakes));

        const acc = typedChars > 0 ? (correctChars / typedChars) * 100 : 0;
        const timeInMin = timeElapsed.current / 60;
        const grossWpm = (typedChars / 5) / timeInMin;
        const finalWpm = Math.round(grossWpm);
        const finalAccuracy = parseFloat(acc.toFixed(2));
        setAccuracy(finalAccuracy);
        setWpm(finalWpm);
        const newSession = { wpm: finalWpm, accuracy: finalAccuracy, timestamp: new Date().toISOString(), duration: timeElapsed.current, difficulty: difficulty };
        const updatedHistory = [...sessionHistory, newSession];
        setSessionHistory(updatedHistory);
        localStorage.setItem('typeMasterSinglePlayerHistory', JSON.stringify(updatedHistory));
    }, [userInput, text, difficulty, sessionHistory, mistakeStats]);

    const handleInputChange = (e) => {
        if (isFinished) return;
        if (!isActive) setIsActive(true);
        playKeySound();
        setUserInput(e.target.value);
    };

    const handleConfirmClear = () => {
        setSessionHistory([]);
        setMistakeStats({});
        localStorage.removeItem('typeMasterSinglePlayerHistory');
        localStorage.removeItem('typeMasterMistakeStats');
        setShowClearConfirm(false);
    };

    const exportToCSV = () => {
        const headers = "Timestamp,WPM,Accuracy,Duration(s),Difficulty\n";
        const csvContent = sessionHistory.map(s => `${s.timestamp},${s.wpm},${s.accuracy},${s.duration},${s.difficulty}`).join("\n");
        const blob = new Blob([headers + csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", "typemaster_history.csv");
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const filteredHistory = useMemo(() => {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const firstDayOfWeek = new Date(today);
        firstDayOfWeek.setDate(today.getDate() - today.getDay());
        if (chartFilter === 'today') return sessionHistory.filter(s => new Date(s.timestamp) >= today);
        if (chartFilter === 'week') return sessionHistory.filter(s => new Date(s.timestamp) >= firstDayOfWeek);
        return sessionHistory;
    }, [sessionHistory, chartFilter]);

    const chartData = useMemo(() => ({
        labels: filteredHistory.map(s => new Date(s.timestamp).toLocaleDateString()),
        datasets: [{ label: 'WPM', data: filteredHistory.map(s => s.wpm), borderColor: currentTheme.primary, backgroundColor: currentTheme.primary, yAxisID: 'y' }, { label: 'Accuracy (%)', data: filteredHistory.map(s => s.accuracy), borderColor: currentTheme.correct, backgroundColor: currentTheme.correct, yAxisID: 'y1' }]
    }), [filteredHistory, currentTheme]);

    const chartOptions = useMemo(() => ({
        responsive: true, interaction: { mode: 'index', intersect: false },
        scales: {
            y: { type: 'linear', display: true, position: 'left', title: { display: true, text: 'WPM', color: currentTheme.text }, ticks: { color: currentTheme.text } },
            y1: { type: 'linear', display: true, position: 'right', min: 0, max: 100, title: { display: true, text: 'Accuracy (%)', color: currentTheme.text }, grid: { drawOnChartArea: false }, ticks: { color: currentTheme.text } },
            x: { ticks: { color: currentTheme.text } },
        },
        plugins: { legend: { labels: { color: currentTheme.text } } },
    }), [currentTheme]);

     return (
        <div className="w-full max-w-4xl">
            <button onClick={() => setMode('menu')} className="absolute top-8 left-8 text-teal-400 hover:text-teal-300">&larr; Back to Menu</button>
            <h1 className={`text-4xl font-bold text-center mb-8 ${currentTheme.primary}`}>Single Player</h1>
            <div className={`p-6 rounded-lg shadow-lg ${currentTheme.panel}`} onClick={() => inputRef.current?.focus()}>
                {isFinished ? (
                    <div className="text-center py-8">
                        <h2 className="text-2xl font-bold mb-4">Results</h2>
                        <div className="flex justify-center space-x-8 text-4xl mb-6">
                            <div><span className={`font-bold ${currentTheme.primary}`}>{wpm}</span><p className="text-sm mt-1">WPM</p></div>
                            <div><span className={`font-bold ${currentTheme.correct}`}>{accuracy}%</span><p className="text-sm mt-1">Accuracy</p></div>
                        </div>
                        <button onClick={() => resetTest()} className={`px-6 py-2 font-bold rounded ${currentTheme.button} transition-transform transform hover:scale-105`}>Try Again</button>
                    </div>
                ) : (
                    <div>
                        <div className="flex flex-wrap justify-center items-center gap-4 mb-4" onClick={e => e.stopPropagation()}>
                            <div className="flex items-center space-x-2">
                                {[30, 60, 120].map(t => <button key={t} onClick={() => { setIsCustomTimeActive(false); setTimeSetting(t); }} disabled={isActive} className={`px-3 py-1 text-sm rounded ${timeSetting === t && !isCustomTimeActive ? currentTheme.button : `${currentTheme.highlight} ${currentTheme.text}`} disabled:opacity-50`}>{t / 60 >= 1 ? `${t/60} min` : `${t} sec`}</button>)}
                                <button onClick={() => { setIsCustomTimeActive(true); if ([30, 60, 120].includes(timeSetting)) setTimeSetting(45); }} disabled={isActive} className={`px-3 py-1 text-sm rounded ${isCustomTimeActive ? currentTheme.button : `${currentTheme.highlight} ${currentTheme.text}`} disabled:opacity-50`}>Custom</button>
                                {isCustomTimeActive && <input type="number" value={timeSetting} onChange={e => setTimeSetting(Number(e.target.value))} disabled={isActive} className={`w-20 p-1 rounded text-center text-sm ${currentTheme.input} border-2 ${currentTheme.caret}`} min="1" max="600" />}
                            </div>
                            <div className="flex items-center space-x-2">
                                {Object.keys(paragraphs).map(level => <button key={level} onClick={() => setDifficulty(level)} disabled={isActive} className={`px-3 py-1 text-sm rounded capitalize ${difficulty === level ? currentTheme.button : `${currentTheme.highlight} ${currentTheme.text}`} disabled:opacity-50`}>{level}</button>)}
                                <button onClick={() => setShowCustomTextModal(true)} disabled={isActive} className={`px-3 py-1 text-sm rounded capitalize ${difficulty === 'custom' ? currentTheme.button : `${currentTheme.highlight} ${currentTheme.text}`} disabled:opacity-50`}>Custom Text</button>
                            </div>
                        </div>
                        <div className="relative">
                            <div className={`text-2xl font-mono p-4 rounded-md ${currentTheme.highlight} leading-relaxed tracking-wider select-none`}>
                                {text.split('').map((char, index) => {
                                    let colorClass = currentTheme.text;
                                    if (index < userInput.length) colorClass = char === userInput[index] ? currentTheme.correct : currentTheme.incorrect;
                                    return <span key={index} className={colorClass}>{char}</span>;
                                })}
                            </div>
                            <input ref={inputRef} type="text" value={userInput} onChange={handleInputChange} className="absolute top-0 left-0 w-full h-full opacity-0 cursor-text" disabled={isFinished} />
                        </div>
                        <div className="flex justify-between items-center mt-4">
                            <div className={`text-3xl font-semibold ${currentTheme.primary}`}>{Math.floor(timer / 60)}:{('0' + timer % 60).slice(-2)}</div>
                            <button onClick={() => resetTest()} className={`px-6 py-2 font-bold rounded ${currentTheme.button} transition-transform transform hover:scale-105`}>Restart</button>
                        </div>
                    </div>
                )}
            </div>

            {sessionHistory.length > 0 && (
                <div className={`mt-8 p-6 rounded-lg shadow-lg ${currentTheme.panel}`}>
                    <div className="flex justify-between items-center mb-4">
                        <h2 className="text-2xl font-bold">Performance Analytics</h2>
                        <div className="flex space-x-2">
                            {['today', 'week', 'all'].map(filter => <button key={filter} onClick={() => setChartFilter(filter)} className={`px-3 py-1 text-sm rounded capitalize ${chartFilter === filter ? currentTheme.button : `${currentTheme.highlight} ${currentTheme.text}`}`}>{filter}</button>)}
                        </div>
                    </div>
                    <div className="h-80"><Line options={chartOptions} data={chartData} /></div>
                    <div className="mt-8">
                        <Heatmap mistakeStats={mistakeStats} currentTheme={currentTheme} />
                    </div>
                    <div className="flex justify-end space-x-4 mt-8">
                        <button onClick={() => setShowClearConfirm(true)} className={`px-4 py-2 text-sm font-bold rounded bg-red-600 hover:bg-red-700 text-white`}>Clear History</button>
                        <button onClick={exportToCSV} className={`px-4 py-2 text-sm font-bold rounded ${currentTheme.button}`}>Export as CSV</button>
                    </div>
                </div>
            )}

            {showCustomTextModal && (
                 <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                    <div className={`${currentTheme.panel} rounded-lg p-8 shadow-xl max-w-lg w-full`}>
                        <h3 className="text-xl font-bold mb-4">Paste Your Text</h3>
                        <textarea value={customText} onChange={(e) => setCustomText(e.target.value)} className={`w-full h-40 p-2 rounded ${currentTheme.input} border-2 ${currentTheme.caret} mb-4`} placeholder="Paste any text you want to practice with here..." />
                        <div className="flex justify-end space-x-4">
                            <button onClick={() => setShowCustomTextModal(false)} className={`px-4 py-2 rounded font-bold ${currentTheme.highlight} hover:opacity-80`}>Cancel</button>
                            <button onClick={() => { if (!customText.trim()) return; setDifficulty('custom'); resetTest(customText); setShowCustomTextModal(false); }} className={`px-4 py-2 rounded font-bold ${currentTheme.button}`}>Start Test</button>
                        </div>
                    </div>
                </div>
            )}
            
            {showClearConfirm && (
                 <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                    <div className={`${currentTheme.panel} rounded-lg p-8 shadow-xl max-w-sm w-full`}>
                        <h3 className="text-xl font-bold mb-4">Are you sure?</h3>
                        <p className={`${currentTheme.text} opacity-80 mb-6`}>This will permanently delete your session history and mistake data. This action cannot be undone.</p>
                        <div className="flex justify-end space-x-4">
                            <button onClick={() => setShowClearConfirm(false)} className={`px-4 py-2 rounded font-bold ${currentTheme.highlight} hover:opacity-80`}>Cancel</button>
                            <button onClick={handleConfirmClear} className="px-4 py-2 rounded font-bold bg-red-600 hover:bg-red-700 text-white">Confirm Clear</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
     );
}

// --- Leaderboard Component ---
function Leaderboard({ db, setMode, currentTheme }) {
    const [leaderboardData, setLeaderboardData] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchLeaderboard = async () => {
            setLoading(true);
            const leaderboardCol = collection(db, 'leaderboard');
            const q = query(leaderboardCol, orderBy('wpm', 'desc'), limit(10));
            const querySnapshot = await getDocs(q);
            const data = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            setLeaderboardData(data);
            setLoading(false);
        };

        fetchLeaderboard();
    }, [db]);

    return (
        <div className="w-full max-w-2xl text-center">
            <button onClick={() => setMode('menu')} className="absolute top-8 left-8 text-teal-400 hover:text-teal-300">&larr; Back to Menu</button>
            <h1 className={`text-5xl font-bold mb-8 ${currentTheme.primary}`}>Leaderboard</h1>
            {loading ? (
                <p>Loading Top Players...</p>
            ) : (
                <div className={`rounded-lg shadow-lg ${currentTheme.panel} overflow-hidden`}>
                    <table className="w-full">
                        <thead className={`${currentTheme.highlight}`}>
                            <tr>
                                <th className="p-4 text-left">Rank</th>
                                <th className="p-4 text-left">Name</th>
                                <th className="p-4 text-right">WPM</th>
                            </tr>
                        </thead>
                        <tbody>
                            {leaderboardData.map((player, index) => (
                                <tr key={player.id} className="border-b border-gray-700 last:border-b-0">
                                    <td className="p-4 text-left font-bold">{index + 1}</td>
                                    <td className="p-4 text-left">{player.name}</td>
                                    <td className={`p-4 text-right font-bold ${currentTheme.primary}`}>{player.wpm}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

// --- Heatmap Component ---
function Heatmap({ mistakeStats, currentTheme }) {
    const keyboardLayout = [
        ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
        ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
        ['z', 'x', 'c', 'v', 'b', 'n', 'm']
    ];

    const maxMistakes = useMemo(() => Math.max(1, ...Object.values(mistakeStats)), [mistakeStats]);

    const getColorForMistakes = (count) => {
        if (!count || count === 0) return currentTheme.highlight;
        const intensity = Math.min(1, count / maxMistakes);
        
        if (currentTheme.name === 'light') {
            return `rgba(239, 68, 68, ${intensity * 0.8})`; 
        }
        return `rgba(255, 82, 82, ${intensity * 0.8})`; 
    };
    
    return (
        <div>
            <h3 className="text-xl font-bold mb-4 text-center">Mistake Heatmap</h3>
            <div className="space-y-1.5 p-2 bg-black/20 rounded-lg">
                {keyboardLayout.map((row, rowIndex) => (
                    <div key={rowIndex} className="flex justify-center gap-1.5">
                        {row.map(key => {
                            const mistakeCount = mistakeStats[key] || 0;
                            return (
                                <div 
                                    key={key} 
                                    className={`w-10 h-10 sm:w-12 sm:h-12 flex items-center justify-center rounded-md font-mono uppercase font-bold text-sm sm:text-base transition-colors`}
                                    style={{ backgroundColor: getColorForMistakes(mistakeCount) }}
                                >
                                    {key}
                                </div>
                            );
                        })}
                    </div>
                ))}
            </div>
        </div>
    );
}