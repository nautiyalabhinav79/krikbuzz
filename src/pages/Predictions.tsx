import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { INITIAL_OVER_PREDICTION, INITIAL_PREDICTION_HISTORY } from '../data/mockData';
import { RunBucket, OverPrediction, PredictionHistoryItem } from '../types';
import { Target, Coins, Trophy, Clock, CheckCircle2, Award, ArrowRight, ShieldCheck, Zap } from 'lucide-react';

export const Predictions: React.FC = () => {
  const { activeMatch, userPoints, setUserPoints } = useApp();
  const [currentPrediction, setCurrentPrediction] = useState<OverPrediction>(INITIAL_OVER_PREDICTION);
  const [history, setHistory] = useState<PredictionHistoryItem[]>(INITIAL_PREDICTION_HISTORY);
  const [timeLeft, setTimeLeft] = useState<number>(currentPrediction.deadlineSeconds);

  // Countdown timer for prediction deadline
  useEffect(() => {
    if (currentPrediction.status === 'locked' || currentPrediction.isSubmitted) return;
    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          setCurrentPrediction(curr => ({ ...curr, status: 'locked' }));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [currentPrediction.status, currentPrediction.isSubmitted]);

  const handleSelectBucket = (bucket: RunBucket) => {
    if (currentPrediction.isSubmitted || currentPrediction.status === 'locked') return;
    setCurrentPrediction(prev => ({ ...prev, selectedBucket: bucket }));
  };

  const handleSubmitPrediction = () => {
    if (!currentPrediction.selectedBucket || currentPrediction.isSubmitted) return;
    setCurrentPrediction(prev => ({ ...prev, isSubmitted: true, status: 'locked' }));
  };

  // Calculate stats
  const totalCorrect = history.filter(h => h.resultType === 'exact').length;
  const accuracy = history.length > 0 ? Number(((totalCorrect / history.length) * 100).toFixed(1)) : 85.0;

  return (
    <div className="p-6 space-y-6 overflow-y-auto max-w-full">
      {/* Top Banner */}
      <div className="bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 mb-1">
            <Target className="w-5 h-5 text-[#00B8C7]" />
            <span className="text-xs font-bold px-2.5 py-0.5 rounded bg-[#00B8C7]/20 text-[#00B8C7] uppercase tracking-wider">
              Fan Prediction Competition
            </span>
          </div>
          <h1 className="text-2xl font-black text-white">Over-by-Over Challenge</h1>
          <p className="text-xs text-[#9699A3] mt-1">Predict match over runs, climb the global ranks, and earn Fan Points!</p>
        </div>

        <div className="flex items-center space-x-4">
          <div className="bg-[#17181D] px-4 py-3 rounded-xl border border-[#262830] flex items-center space-x-3">
            <Coins className="w-6 h-6 text-amber-400" />
            <div>
              <div className="text-[10px] text-[#9699A3] uppercase tracking-wider font-bold">Points Balance</div>
              <div className="text-base font-mono font-black text-white">{userPoints.toLocaleString()} PTS</div>
            </div>
          </div>
          <div className="bg-[#17181D] px-4 py-3 rounded-xl border border-[#262830] flex items-center space-x-3">
            <Trophy className="w-6 h-6 text-[#7057B8]" />
            <div>
              <div className="text-[10px] text-[#9699A3] uppercase tracking-wider font-bold">Accuracy</div>
              <div className="text-base font-mono font-black text-[#00B8C7]">{accuracy}%</div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Predictor Arena (2 Cols) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Prominent Predict Next Over Runs Card */}
          <div className="bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl relative overflow-hidden">
            <div className="absolute right-0 top-0 w-64 h-full bg-gradient-to-l from-[#7057B8]/15 to-transparent pointer-events-none" />

            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-2">
                <Zap className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">Predict Next Over Runs</h3>
              </div>
              <div className="flex items-center space-x-2 bg-[#17181D] px-3 py-1.5 rounded-xl border border-[#262830]">
                <Clock className="w-3.5 h-3.5 text-[#00B8C7]" />
                <span className="text-xs font-mono font-bold text-[#00B8C7]">
                  {currentPrediction.status === 'locked' ? 'OVER LOCKED' : `Locks in ${timeLeft}s`}
                </span>
              </div>
            </div>

            {/* Match & Batting Info */}
            <div className="bg-[#262830] rounded-xl p-4 mb-6 flex items-center justify-between text-xs">
              <div>
                <div className="text-[#9699A3]">Active Match</div>
                <div className="font-bold text-white mt-0.5">{activeMatch.team1.shortName} vs {activeMatch.team2.shortName} ({activeMatch.format})</div>
              </div>
              <div className="text-right">
                <div className="text-[#9699A3]">Batting Team</div>
                <div className="font-bold text-[#00B8C7] mt-0.5">{activeMatch.team2.name} (Innings {activeMatch.currentInnings})</div>
              </div>
              <div className="text-right">
                <div className="text-[#9699A3]">Target Over</div>
                <div className="font-bold text-white font-mono mt-0.5">Over #{currentPrediction.overNumber}</div>
              </div>
            </div>

            {/* Selection Buckets */}
            <div className="mb-6">
              <div className="text-xs font-semibold text-[#9699A3] mb-3">Select Run Range Bucket:</div>
              <div className="grid grid-cols-3 gap-4">
                {(['0-5', '6-10', '11+'] as RunBucket[]).map(bucket => {
                  const isSelected = currentPrediction.selectedBucket === bucket;
                  const isLocked = currentPrediction.isSubmitted || currentPrediction.status === 'locked';

                  return (
                    <button
                      key={bucket}
                      disabled={isLocked}
                      onClick={() => handleSelectBucket(bucket)}
                      className={`p-5 rounded-2xl border text-center transition-all flex flex-col items-center justify-center ${
                        isSelected 
                          ? 'bg-[#7057B8] text-white border-[#7057B8] shadow-lg shadow-[#7057B8]/30 scale-[1.02]' 
                          : 'bg-[#17181D] hover:bg-[#262830] text-[#F2F2F4] border-[#262830]'
                      }`}
                    >
                      <span className="text-xl font-black font-mono mb-1">{bucket}</span>
                      <span className={`text-[10px] uppercase font-semibold ${isSelected ? 'text-white/80' : 'text-[#9699A3]'}`}>
                        {bucket === '0-5' ? 'Tight Over' : bucket === '6-10' ? 'Moderate Over' : 'Explosive Over'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Submit / Locked State */}
            {currentPrediction.isSubmitted ? (
              <div className="bg-emerald-500/20 border border-emerald-500/40 rounded-xl p-4 flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  <div>
                    <div className="text-xs font-bold text-emerald-400">Prediction Locked & Submitted!</div>
                    <div className="text-xs text-[#9699A3]">Your choice: <span className="text-white font-bold font-mono">{currentPrediction.selectedBucket} runs</span> for Over #{currentPrediction.overNumber}</div>
                  </div>
                </div>
                <span className="text-xs font-mono font-bold text-emerald-400 bg-[#17181D] px-3 py-1.5 rounded-lg">
                  Awaiting Result
                </span>
              </div>
            ) : currentPrediction.status === 'locked' ? (
              <div className="bg-amber-500/20 border border-amber-500/40 rounded-xl p-4 text-xs font-bold text-amber-400 flex items-center justify-between">
                <span>Over #{currentPrediction.overNumber} has started. Predictions locked for this over.</span>
              </div>
            ) : (
              <button
                disabled={!currentPrediction.selectedBucket}
                onClick={handleSubmitPrediction}
                className={`w-full py-3.5 rounded-xl font-bold text-sm shadow-xl transition-all flex items-center justify-center space-x-2 ${
                  currentPrediction.selectedBucket 
                    ? 'bg-[#00B8C7] hover:bg-[#00B8C7]/80 text-black shadow-[#00B8C7]/20 cursor-pointer' 
                    : 'bg-[#262830] text-[#9699A3] cursor-not-allowed opacity-50'
                }`}
              >
                <span>Submit Over Prediction</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Prediction History */}
          <div className="bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4">Past Over Predictions History</h3>
            <div className="space-y-3">
              {history.map((h) => (
                <div key={h.id} className="bg-[#262830] border border-[#262830] rounded-xl p-4 flex items-center justify-between text-xs">
                  <div className="flex items-center space-x-4">
                    <span className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold font-mono text-sm ${h.resultType === 'exact' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : h.resultType === 'adjacent' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' : 'bg-[#17181D] text-[#9699A3]'}`}>
                      {h.resultType === 'exact' ? '✓' : h.resultType === 'adjacent' ? '~' : '✕'}
                    </span>
                    <div>
                      <div className="font-bold text-white">Over #{h.overNumber} • <span className="text-[#9699A3]">{h.matchTitle}</span></div>
                      <div className="text-[#9699A3] mt-0.5">
                        Predicted: <span className="text-white font-mono font-bold">{h.predictedBucket}</span> | Actual Runs: <span className="text-[#00B8C7] font-mono font-bold">{h.actualRuns} runs ({h.actualBucket})</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <span className={`font-bold ${h.pointsEarned > 0 ? 'text-emerald-400' : 'text-[#9699A3]'}`}>
                      +{h.pointsEarned} PTS
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Scoring Rules & Guidelines */}
        <div className="space-y-6">
          <div className="bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-center space-x-2">
              <Award className="w-5 h-5 text-[#00B8C7]" />
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">Competition Scoring</h3>
            </div>
            <p className="text-xs text-[#9699A3] leading-relaxed">
              Earn Fan Points based on how accurately your predicted run bucket matches the actual total runs scored in the target over:
            </p>

            <div className="space-y-3 pt-2">
              <div className="bg-[#262830] p-3.5 rounded-xl border border-emerald-500/30 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-emerald-400">Exact Bucket Match</div>
                  <div className="text-[10px] text-[#9699A3]">Correct run range predicted</div>
                </div>
                <span className="text-sm font-mono font-bold text-emerald-400 bg-[#17181D] px-2.5 py-1 rounded-lg">
                  +10 PTS
                </span>
              </div>

              <div className="bg-[#262830] p-3.5 rounded-xl border border-amber-500/30 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-amber-400">Adjacent Bucket</div>
                  <div className="text-[10px] text-[#9699A3]">Within 1 bucket of actual result</div>
                </div>
                <span className="text-sm font-mono font-bold text-amber-400 bg-[#17181D] px-2.5 py-1 rounded-lg">
                  +3 PTS
                </span>
              </div>

              <div className="bg-[#262830] p-3.5 rounded-xl border border-[#262830] flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-[#9699A3]">Incorrect Prediction</div>
                  <div className="text-[10px] text-[#9699A3]">More than 1 bucket away</div>
                </div>
                <span className="text-sm font-mono font-bold text-[#9699A3] bg-[#17181D] px-2.5 py-1 rounded-lg">
                  0 PTS
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
