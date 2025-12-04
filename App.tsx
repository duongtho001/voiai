import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { generateSpeech } from './services/geminiService';
import { createWavBlob } from './utils/audioUtils';
import { VOICES_BY_LANGUAGE, BANNED_WORDS, TOKEN_PER_CHAR, PRICE_PER_1K_TOKENS, SCENARIOS } from './constants';
import { Voice } from './types';

// --- UI Atom Components ---

const Label: React.FC<{ children: React.ReactNode; htmlFor?: string }> = ({ children, htmlFor }) => (
  <label htmlFor={htmlFor} className="block text-sm font-medium text-gray-700 mb-1">{children}</label>
);

const Field: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="mb-4">{children}</div>
);

const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = (props) => (
  <select
    {...props}
    className={
      "w-full rounded-md border border-gray-300 bg-white p-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 " +
      (props.className ?? "")
    }
  />
);

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
}

const Button: React.FC<ButtonProps> = ({ loading, ...rest }) => (
  <button
    {...rest}
    className={
      "inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold shadow-sm transition-all active:scale-[.98] disabled:opacity-50 " +
      "bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-indigo-300 " +
      (rest.className ?? "")
    }
  >
    {loading ? (
      <>
        <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
        Processing...
      </>
    ) : rest.children}
  </button>
);

interface CardProps {
  children: React.ReactNode;
  title?: string;
  desc?: string;
}

const Card: React.FC<CardProps> = ({ children, title, desc }) => (
  <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm h-full flex flex-col transition-shadow hover:shadow-md">
    {title && (
      <div className="mb-3 border-b border-gray-100 pb-2">
        <h3 className="text-base font-semibold text-gray-800">{title}</h3>
        {desc && <p className="text-xs text-gray-500">{desc}</p>}
      </div>
    )}
    <div className="flex-grow">{children}</div>
  </div>
);

// --- Top Bar Component ---
const TopBar = () => (
  <div className="bg-gradient-to-r from-slate-900 to-indigo-900 text-white shadow-lg">
    <div className="max-w-7xl mx-auto px-4 py-2.5 flex flex-col sm:flex-row justify-between items-center text-sm font-medium gap-2">
      <div className="flex items-center gap-2">
        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-indigo-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
        </svg>
        <span className="tracking-wide">App của Thọ - 0934415387</span>
      </div>
      <a 
        href="https://zalo.me/g/sgkzgk550" 
        target="_blank" 
        rel="noopener noreferrer" 
        className="flex items-center gap-2 bg-white/10 hover:bg-white/20 px-4 py-1 rounded-full transition-all duration-300 border border-white/10"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-blue-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
          <circle cx="9" cy="7" r="4"></circle>
          <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
          <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
        </svg>
        <span>Tham Gia Nhóm Zalo tạo app</span>
      </a>
    </div>
  </div>
);

export default function App() {
  const [text, setText] = useState("");
  const [language, setLanguage] = useState('vi');
  const [voiceId, setVoiceId] = useState<string>(VOICES_BY_LANGUAGE['vi'].female[0].id);
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(0);
  const [isSSML, setIsSSML] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  
  // API Key state
  const [apiKeys, setApiKeys] = useState("");

  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Load API keys from localStorage on mount
  useEffect(() => {
    const savedKeys = localStorage.getItem('gemini_api_keys');
    if (savedKeys) {
      setApiKeys(savedKeys);
    } else if (process.env.API_KEY) {
      // Initialize with env var if no local storage
      setApiKeys(process.env.API_KEY);
    }
  }, []);

  // Save API keys to localStorage whenever they change
  useEffect(() => {
    localStorage.setItem('gemini_api_keys', apiKeys);
  }, [apiKeys]);

  const charCount = text.length;
  const estTokens = useMemo(() => charCount * TOKEN_PER_CHAR, [charCount]);
  const estCost = useMemo(() => (estTokens / 1000) * PRICE_PER_1K_TOKENS, [estTokens]);

  const violations = useMemo(() => {
    const lowerText = text.toLowerCase();
    return BANNED_WORDS.filter(word => lowerText.includes(word));
  }, [text]);

  const selectedVoice = useMemo<Voice>(() => {
    const allVoices = [
      ...VOICES_BY_LANGUAGE[language].female, 
      ...VOICES_BY_LANGUAGE[language].male
    ];
    return allVoices.find(v => v.id === voiceId)!;
  }, [voiceId, language]);

  const handleSynthesize = useCallback(async () => {
    if (!text.trim()) {
      setError("Please enter some text to synthesize.");
      return;
    }
    if (violations.length > 0) {
      setError(`Content contains banned words: ${violations.join(", ")}`);
      return;
    }

    // Parse keys from input: split by new line, trim, filter empty
    const validKeys = apiKeys
      .split('\n')
      .map(k => k.trim())
      .filter(k => k.length > 0);

    if (validKeys.length === 0) {
      setError("Vui lòng nhập ít nhất 1 API Key trong phần Settings.");
      return;
    }

    setError(null);
    setLoading(true);
    setAudioUrl(null);

    let success = false;
    let lastError: any = null;

    // Failover logic: Try keys one by one
    for (let i = 0; i < validKeys.length; i++) {
      const key = validKeys[i];
      try {
        console.log(`Attempting with Key #${i + 1} (${key.slice(0, 4)}...${key.slice(-4)})`);
        
        const base64Audio = await generateSpeech({
          text,
          voiceId: selectedVoice.apiId,
          speed: speed,
          pitch: pitch,
          isSSML
        }, key);

        const wavBlob = createWavBlob(base64Audio);
        const url = URL.createObjectURL(wavBlob);
        setAudioUrl(url);
        success = true;

        setTimeout(() => {
          audioRef.current?.play().catch(console.error);
        }, 100);
        
        break; // Stop loop on success
      } catch (e: any) {
        console.warn(`Key #${i + 1} failed:`, e.message);
        lastError = e;
        // Loop continues to next key
      }
    }

    if (!success) {
      console.error(lastError);
      setError(`Tất cả các API Key đều lỗi. Lỗi cuối cùng: ${lastError?.message || "Unknown error"}`);
    }

    setLoading(false);
  }, [text, selectedVoice, speed, pitch, isSSML, violations, apiKeys]);
  
  const handleDownload = useCallback(() => {
    if (!audioUrl) return;
    const a = document.createElement("a");
    a.href = audioUrl;
    a.download = `tts_${voiceId}_${new Date().toISOString().replace(/[:.]/g, '-')}.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [audioUrl, voiceId]);

  const handleLanguageChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newLang = e.target.value;
    setLanguage(newLang);
    // Reset voice selection to the first available voice of the new language
    const newLangVoices = VOICES_BY_LANGUAGE[newLang];
    const firstVoice = newLangVoices.female[0] || newLangVoices.male[0];
    if(firstVoice) {
      setVoiceId(firstVoice.id);
    }
  };

  const { male: maleVoices, female: femaleVoices } = VOICES_BY_LANGUAGE[language];

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col font-sans">
      <TopBar />
      
      <div className="mx-auto max-w-7xl w-full space-y-6 p-4 sm:p-6 lg:p-8">
        <header className="text-center mb-8">
          <h1 className="text-3xl font-extrabold tracking-tight text-gray-900 sm:text-5xl mb-2 bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 to-violet-600">
            AI Voice Studio
          </h1>
          <p className="text-base text-gray-600 max-w-2xl mx-auto">
            Powered by Google Gemini. Tạo giọng đọc đa ngôn ngữ chất lượng cao với hỗ trợ SSML.
          </p>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Settings */}
          <div className="lg:col-span-4 space-y-6">
            <Card title="Cấu hình (Settings)" desc="Nhập Key và chọn giọng đọc">
              <Field>
                <Label htmlFor="api-keys">
                  Gemini API Keys
                  <span className="ml-2 inline-flex items-center rounded-md bg-yellow-50 px-2 py-1 text-xs font-medium text-yellow-800 ring-1 ring-inset ring-yellow-600/20">
                    Multi-key Support
                  </span>
                </Label>
                <textarea
                  id="api-keys"
                  className="w-full rounded-md border border-gray-300 bg-white p-2 text-xs font-mono shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 placeholder-gray-400"
                  rows={4}
                  placeholder="AIzaSy... (Key 1)&#10;AIzaSy... (Key 2)&#10;Mỗi dòng một key"
                  value={apiKeys}
                  onChange={(e) => setApiKeys(e.target.value)}
                  spellCheck={false}
                />
                <p className="text-[11px] text-gray-500 mt-1 italic">
                  * Hệ thống sẽ tự động chuyển sang key tiếp theo nếu key đang dùng bị hết hạn mức (Quota Exceeded).
                </p>
              </Field>

              <Field>
                <Label htmlFor="lang-select">Ngôn ngữ (Language)</Label>
                <Select id="lang-select" value={language} onChange={handleLanguageChange}>
                  <option value="vi">Tiếng Việt</option>
                  <option value="en">English</option>
                  <option value="zh">中文 (Chinese)</option>
                  <option value="es">Español (Spanish)</option>
                  <option value="fr">Français (French)</option>
                  <option value="de">Deutsch (German)</option>
                  <option value="it">Italiano (Italian)</option>
                  <option value="pt">Português (Portuguese)</option>
                  <option value="ru">Русский (Russian)</option>
                  <option value="ja">日本語 (Japanese)</option>
                  <option value="ko">한국어 (Korean)</option>
                  <option value="ar">العربية (Arabic)</option>
                  <option value="hi">हिन्दी (Hindi)</option>
                  <option value="bn">বাংলা (Bengali)</option>
                  <option value="id">Bahasa Indonesia</option>
                  <option value="tr">Türkçe (Turkish)</option>
                  <option value="nl">Nederlands (Dutch)</option>
                  <option value="pl">Polski (Polish)</option>
                  <option value="sv">Svenska (Swedish)</option>
                  <option value="no">Norsk (Norwegian)</option>
                  <option value="da">Dansk (Danish)</option>
                  <option value="fi">Suomi (Finnish)</option>
                  <option value="el">Ελληνικά (Greek)</option>
                  <option value="cs">Čeština (Czech)</option>
                  <option value="hu">Magyar (Hungarian)</option>
                  <option value="ro">Română (Romanian)</option>
                  <option value="th">ไทย (Thai)</option>
                  <option value="he">עברית (Hebrew)</option>
                  <option value="uk">Українська (Ukrainian)</option>
                  <option value="ms">Bahasa Melayu (Malay)</option>
                  <option value="fa">فارسی (Persian)</option>
                  <option value="fil">Filipino</option>
                  <option value="af">Afrikaans</option>
                  <option value="bg">Български (Bulgarian)</option>
                  <option value="ca">Català (Catalan)</option>
                  <option value="hr">Hrvatski (Croatian)</option>
                  <option value="et">Eesti (Estonian)</option>
                  <option value="gl">Galego (Galician)</option>
                  <option value="is">Íslenska (Icelandic)</option>
                  <option value="lt">Lietuvių (Lithuanian)</option>
                  <option value="lv">Latviešu (Latvian)</option>
                  <option value="mk">Македонски (Macedonian)</option>
                  <option value="sk">Slovenčina (Slovak)</option>
                  <option value="sl">Slovenščina (Slovenian)</option>
                  <option value="sr">Српски (Serbian)</option>
                  <option value="sw">Kiswahili (Swahili)</option>
                  <option value="ur">اردو (Urdu)</option>
                  <option value="gu">ગુજરાતી (Gujarati)</option>
                  <option value="kn">ಕನ್ನಡ (Kannada)</option>
                  <option value="ml">മലയാളം (Malayalam)</option>
                  <option value="mr">मराठी (Marathi)</option>
                  <option value="ta">தமிழ் (Tamil)</option>
                  <option value="te">తెలుగు (Telugu)</option>
                  <option value="jv">Basa Jawa (Javanese)</option>
                </Select>
              </Field>
              
              <Field>
                <Label htmlFor="voice-select">Giọng đọc (Voice)</Label>
                <Select
                  id="voice-select"
                  value={voiceId}
                  onChange={(e) => setVoiceId(e.target.value)}
                >
                  {femaleVoices.length > 0 && (
                    <optgroup label="Giọng nữ">
                      {femaleVoices.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {maleVoices.length > 0 && (
                    <optgroup label="Giọng nam">
                      {maleVoices.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </Select>
                {selectedVoice && (
                  <p className="mt-2 text-xs text-gray-500 bg-gray-50 p-2 rounded">
                    {selectedVoice.description}
                  </p>
                )}
              </Field>

              <Field>
                <div className="flex justify-between items-center mb-1">
                  <Label htmlFor="speed-range">Tốc độ (Speed)</Label>
                  <span className="text-xs font-mono bg-gray-100 px-1 rounded">{speed.toFixed(2)}x</span>
                </div>
                <input id="speed-range" type="range" min={0.5} max={2} step={0.01} value={speed} onChange={e => setSpeed(parseFloat(e.target.value))} className="w-full h-2 bg-indigo-200 rounded-lg appearance-none cursor-pointer accent-indigo-600" disabled={isSSML}/>
              </Field>
              
              <Field>
                <div className="flex justify-between items-center mb-1">
                  <Label htmlFor="pitch-range">Cao độ (Pitch)</Label>
                  <span className="text-xs font-mono bg-gray-100 px-1 rounded">{pitch > 0 ? '+' : ''}{pitch} st</span>
                </div>
                <input id="pitch-range" type="range" min={-20} max={20} step={0.1} value={pitch} onChange={e => setPitch(parseFloat(e.target.value))} className="w-full h-2 bg-indigo-200 rounded-lg appearance-none cursor-pointer accent-indigo-600" disabled={isSSML}/>
              </Field>
              
              <div className="flex items-center gap-3 mt-6 p-3 bg-indigo-50 rounded-lg border border-indigo-100">
                <div className="flex h-5 items-center">
                  <input id="ssml-checkbox" type="checkbox" checked={isSSML} onChange={e => setIsSSML(e.target.checked)} className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"/>
                </div>
                <div className="text-sm">
                  <label htmlFor="ssml-checkbox" className="font-medium text-gray-900">Enable SSML Mode</label>
                  <p className="text-xs text-gray-500">Tắt chỉnh tốc độ/cao độ để dùng thẻ XML.</p>
                </div>
              </div>
            </Card>
          </div>

          {/* Right Column: Input & Result */}
          <div className="lg:col-span-8 space-y-6 flex flex-col h-full">
            <div className="flex-grow">
            <Card title="Nội dung (Content)" desc={isSSML ? "Nhập mã SSML hợp lệ" : "Nhập văn bản thường"}>
              <textarea
                className="h-full min-h-[250px] w-full resize-none rounded-lg border border-gray-300 p-4 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono leading-relaxed"
                placeholder={isSSML ? '<speak>\n  Xin chào <emphasis>thế giới</emphasis>!\n</speak>' : "Nhập nội dung văn bản cần chuyển đổi sang giọng nói tại đây..."}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <div className="mt-3 flex items-center justify-between text-xs text-gray-500 border-t pt-2">
                <span className="bg-gray-100 px-2 py-1 rounded">Ký tự: {charCount.toLocaleString()}</span>
                <span className="bg-gray-100 px-2 py-1 rounded">Chi phí ước tính: ~${estCost.toFixed(6)}</span>
              </div>
              {violations.length > 0 && (
                <div className="mt-3 p-2 bg-red-50 border border-red-200 rounded text-xs text-red-600 font-medium flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                  Từ khóa cấm: {violations.join(", ")}
                </div>
              )}
            </Card>
            </div>

            <Card title="Kết quả & Thao tác">
              <div className="flex flex-col sm:flex-row gap-3">
                <Button onClick={handleSynthesize} disabled={loading || !text.trim()} loading={loading} className="w-full sm:w-auto text-base py-2.5">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM14.657 2.929a1 1 0 011.414 0A9.972 9.972 0 0119 10a9.972 9.972 0 01-2.929 7.071 1 1 0 01-1.414-1.414A7.971 7.971 0 0017 10c0-2.21-.894-4.208-2.343-5.657a1 1 0 010-1.414zm-2.829 2.828a1 1 0 011.415 0A5.983 5.983 0 0115 10a5.984 5.984 0 01-1.757 4.243 1 1 0 01-1.415-1.415A3.984 3.984 0 0013 10a3.983 3.983 0 00-1.172-2.828 1 1 0 010-1.414z" clipRule="evenodd" />
                  </svg>
                  Đọc ngay (Generate)
                </Button>
                <Button onClick={handleDownload} disabled={!audioUrl} className="w-full sm:w-auto bg-white text-gray-700 border border-gray-300 hover:bg-gray-50 disabled:bg-gray-100 disabled:text-gray-400">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clipRule="evenodd" />
                  </svg>
                  Tải về WAV
                </Button>
              </div>
              
              {error && (
                <div className="mt-4 p-3 bg-red-100 border border-red-300 text-red-700 rounded-lg text-sm flex items-start gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" viewBox="0 0 20 20" fill="currentColor">
                     <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                  <span>{error}</span>
                </div>
              )}
              
              <div className={`mt-6 transition-opacity duration-500 ${audioUrl ? 'opacity-100' : 'opacity-40 grayscale pointer-events-none'}`}>
                 <audio ref={audioRef} src={audioUrl ?? undefined} controls className="w-full h-12 rounded-lg" />
              </div>
            </Card>
          </div>
        </div>

        <div className="mt-8">
          <Card title="Kịch bản mẫu nhanh (Quick Scenarios)" desc="Chọn để điền nhanh nội dung">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {SCENARIOS.map((p) => (
                <button
                  key={p.name}
                  onClick={() => setText(p.text)}
                  className="group relative flex flex-col items-start justify-start rounded-lg border border-gray-200 p-3 text-left transition-all hover:bg-indigo-50 hover:border-indigo-200 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 h-full"
                >
                  <div className="mb-1 font-semibold text-gray-800 text-sm group-hover:text-indigo-700">{p.name}</div>
                  <div className="text-xs text-gray-500 line-clamp-3 leading-relaxed">{p.text}</div>
                </button>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}