import React, { useRef, useState } from 'react';
import { Camera, Mic, MicOff, Send, Volume2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface VoiceCommandBarProps {
  activeTab: string;
  onNavigate: (tab: string) => void;
  onOpenCamera: () => void;
  onVoiceBillAction?: (res: any) => void;
}

export const VoiceCommandBar: React.FC<VoiceCommandBarProps> = ({
  activeTab,
  onNavigate,
  onOpenCamera,
  onVoiceBillAction,
}) => {
  const [open, setOpen] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [listening, setListening] = useState(false);
  const [text, setText] = useState('');
  const [reply, setReply] = useState('');
  const [resultData, setResultData] = useState<any>(null);
  const recRef = useRef<any>(null);

  const speak = (msg: string) => {
    if ('speechSynthesis' in window && msg) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(msg);
      u.lang = 'hi-IN';
      window.speechSynthesis.speak(u);
    }
  };

  const executeCommand = async (cmdText: string) => {
    const clean = cmdText.trim();
    if (!clean) return;
    try {
      const res = await apiFetch<any>('/api/v7/voice-command', {
        method: 'POST',
        body: JSON.stringify({ text: clean, context: activeTab }),
      });
      setReply(res.spokenReply || '');
      setResultData(res);
      speak(res.spokenReply || '');

      if (res.intent === 'NAVIGATE' && res.tab) {
        onNavigate(res.tab);
      } else if ((res.intent === 'BILL_ADD_ITEM' || res.intent === 'BILL_ACTION') && onVoiceBillAction) {
        onVoiceBillAction(res);
      }
    } catch (err) {
      setReply((err as Error).message);
    }
  };

  const startMic = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setOpen(true);
      setReply('Voice recognition is not supported in this browser. Type your command below.');
      return;
    }
    setOpen(true);
    const rec = new SpeechRec();
    rec.lang = 'hi-IN';
    rec.interimResults = false;
    recRef.current = rec;
    setListening(true);
    rec.onresult = (e: any) => {
      const transcript = e.results?.[0]?.[0]?.transcript || '';
      setText(transcript);
      setListening(false);
      if (transcript) executeCommand(transcript);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const stopMic = () => {
    recRef.current?.stop();
    setListening(false);
  };

  return (
    <>
      <div className="flex items-center gap-1.5">
        <button
          onClick={onOpenCamera}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-bold hover:bg-teal-800"
          title="Universal AI Camera Scanner"
        >
          <Camera className="w-4 h-4" />
          <span className="hidden sm:inline">Scan</span>
        </button>
        <button
          onClick={listening ? stopMic : startMic}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold ${
            listening
              ? 'bg-red-600 text-white animate-pulse'
              : 'bg-indigo-600 text-white hover:bg-indigo-700'
          }`}
          title="AI Voice Control (Hindi / Hinglish / English)"
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          <span className="hidden sm:inline">{listening ? 'Stop' : 'Voice'}</span>
        </button>
      </div>

      {open && (
        <div
          className={`no-print fixed z-50 ${
            handsFree
              ? 'inset-0 bg-slate-950/95 text-white flex flex-col justify-center p-6'
              : 'bottom-20 md:bottom-5 right-4 w-[92vw] max-w-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4'
          } space-y-3`}
        >
          <div className="flex items-center justify-between">
            <div className="font-extrabold text-sm flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-indigo-500" />
              {handsFree ? 'Hands-Free Shopkeeper Mode' : 'AI Voice & Command Bar'}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setHandsFree(!handsFree)}
                className="px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-800 text-[11px] font-bold"
              >
                {handsFree ? 'Normal View' : 'Hands-Free Mode'}
              </button>
              <button
                onClick={() => {
                  stopMic();
                  setOpen(false);
                }}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              onClick={listening ? stopMic : startMic}
              className={`px-4 py-3 rounded-xl font-bold text-sm flex items-center gap-2 ${
                listening ? 'bg-red-600 text-white' : 'bg-indigo-600 text-white'
              }`}
            >
              {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              {listening ? 'Stop Mic' : 'Speak'}
            </button>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && executeCommand(text)}
              placeholder='Type or speak: "Billing kholo", "Paracetamol ka stock dikhao"'
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent text-sm"
            />
            <button
              onClick={() => executeCommand(text)}
              className="px-3 py-2 rounded-xl bg-teal-700 text-white"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>

          {reply && (
            <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-900 dark:text-indigo-200 text-sm font-semibold">
              {reply}
            </div>
          )}

          {resultData?.products && (
            <div className="max-h-40 overflow-y-auto space-y-1 text-xs">
              {resultData.products.map((p: any) => (
                <div key={p.id} className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900 flex justify-between">
                  <span className="font-bold">{p.name}</span>
                  <span>Stock: {p.availableStock} • MRP ₹{p.mrp}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
};
