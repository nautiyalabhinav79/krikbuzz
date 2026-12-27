import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { INITIAL_OVER_PREDICTION, INITIAL_PREDICTION_HISTORY } from '../data/mockData';
import { ApiError, predictionApi } from '../services/api';
import { ApiPrediction, RunBucket, PredictionHistoryItem } from '../types';
import { Target, Coins, Trophy, Clock, CheckCircle2, Award, ArrowRight, Zap, AlertCircle, LogIn } from 'lucide-react';

export const Predictions: React.FC = () => {
  const {
    activeMatch,
    activeMatchKey,
    userPoints,
    user,
    openAuthModal,
    apiConnected,
    predictionVersion,
    refreshUser,
  } = useApp();

  const currInn = activeMatch.currentInnings === 1 ? activeMatch.innings1 : activeMatch.innings2;
  const currLegalBalls =
    typeof currInn.legalBalls === 'number'
      ? currInn.legalBalls
      : Math.floor(currInn.overs) * 6 + Math.round((currInn.overs % 1) * 10);
  const completedOvers = Math.floor(currLegalBalls / 6);
  const ballsInCurrentOver = currLegalBalls % 6;
  const currentOverHasIllegalBall = currInn.recentBalls.some(
    (b) =>
      b.innings === activeMatch.currentInnings &&
      b.overNumber === completedOvers &&
      (b.demoCycle === undefined || activeMatch.demoCycle === undefined || b.demoCycle === activeMatch.demoCycle),
  );
  const computedNextOver =
    ballsInCurrentOver === 0
      ? currentOverHasIllegalBall
        ? completedOvers + 2
        : completedOvers + 1
      : completedOvers + 2;

  const [targetOver, setTargetOver] = useState<number>(
    apiConnected ? computedNextOver : INITIAL_OVER_PREDICTION.overNumber,
  );
  const [selectedBucket, setSelectedBucket] = useState<RunBucket | undefined>(undefined);
  const [isSubmitted, setIsSubmitted] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [serverPredictions, setServerPredictions] = useState<ApiPrediction[]>([]);
  const [localHistory] = useState<PredictionHistoryItem[]>(INITIAL_PREDICTION_HISTORY);
  const [retryTick, setRetryTick] = useState<number>(0);

  useEffect(() => {
    setError('');
    setSuccessMsg('');
    if (!apiConnected) {
      setTargetOver(INITIAL_OVER_PREDICTION.overNumber);
      setIsSubmitted(false);
      return;
    }
    setTargetOver(computedNextOver);
  }, [activeMatchKey, activeMatch.currentInnings, apiConnected, computedNextOver]);

  useEffect(() => {
    if (!apiConnected || !user) {
      setServerPredictions([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    predictionApi
      .mine(activeMatchKey)
      .then((res) => {
        if (cancelled) return;
        setServerPredictions(res.predictions);
        if (res.nextOpenOver !== null) {
          setTargetOver(res.nextOpenOver);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError('Unable to load your predictions right now.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiConnected, user, activeMatchKey, predictionVersion, retryTick]);

  const activeServerPred = serverPredictions.find(
    (p) =>
      p.innings === activeMatch.currentInnings &&
      p.over === targetOver &&
      (p.demoCycle ?? 1) === (activeMatch.demoCycle ?? 1),
  );

  const effectiveSubmitted = apiConnected ? Boolean(activeServerPred) : isSubmitted;
  const effectiveBucket = apiConnected ? activeServerPred?.bucket ?? selectedBucket : selectedBucket;

  const overStartLegalBalls = (targetOver - 1) * 6;
  const targetOverHasBall = currInn.recentBalls.some(
    (b) =>
      b.innings === activeMatch.currentInnings &&
      b.overNumber === targetOver - 1 &&
      (b.demoCycle === undefined || activeMatch.demoCycle === undefined || b.demoCycle === activeMatch.demoCycle),
  );
  const isOverLocked =
    activeMatch.status !== 'live' ||
    (apiConnected && (currLegalBalls > overStartLegalBalls || targetOverHasBall));

  const handleSelectBucket = (bucket: RunBucket) => {
    if (effectiveSubmitted || isOverLocked) return;
    setSelectedBucket(bucket);
    setError('');
  };

  const handleSubmitPrediction = async () => {
    if (!selectedBucket || effectiveSubmitted) return;
    setError('');
    setSuccessMsg('');

    if (!apiConnected) {
      setIsSubmitted(true);
      setSuccessMsg(`Local demo prediction saved: ${selectedBucket} runs for Over #${targetOver}.`);
      return;
    }

    if (!user) {
      openAuthModal();
      return;
    }

    setSubmitting(true);
    try {
      const res = await predictionApi.submit(activeMatchKey, {
        innings: activeMatch.currentInnings,
        over: targetOver,
        bucket: selectedBucket,
      });
      setServerPredictions((prev) => [res.prediction, ...prev]);
      setSuccessMsg(
        `Prediction locked for Innings ${res.prediction.innings}, Over #${res.prediction.over} (${res.prediction.bucket}).`,
      );
      void refreshUser();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit prediction.');
    } finally {
      setSubmitting(false);
    }
  };

  const history: PredictionHistoryItem[] = apiConnected
    ? serverPredictions
        .filter((p) => p.status === 'settled')
        .map((p) => ({
          id: p.id,
          matchTitle: activeMatch.title,
          overNumber: p.over,
          predictedBucket: p.bucket,
          actualRuns: p.actualRuns ?? 0,
          actualBucket: p.actualBucket ?? '0-5',
          pointsEarned: p.pointsEarned,
          resultType: p.resultType ?? 'incorrect',
        }))
    : localHistory;

  const totalCorrect = history.filter((h) => h.resultType === 'exact').length;
  const accuracy = history.length > 0 ? Number(((totalCorrect / history.length) * 100).toFixed(1)) : 0;

  return (
    <div className="p-4 sm:p-6 space-y-5 sm:space-y-6 max-w-full min-w-0">
      {/* Top Banner */}
      <div className="bg-[#202126] border border-[#262830] rounded-2xl p-4 sm:p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 mb-1">
            <Target className="w-5 h-5 text-[#00B8C7]" aria-hidden="true" />
            <span className="text-xs font-bold px-2.5 py-0.5 rounded bg-[#00B8C7]/20 text-[#00B8C7] uppercase tracking-wider">
              Fan Prediction Competition
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white">Over-by-Over Challenge</h1>
          <p className="text-xs text-[#9699A3] mt-1">Predict match over runs, climb the global ranks, and earn Fan Points!</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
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
                  {isOverLocked ? 'OVER LOCKED' : effectiveSubmitted ? 'SUBMITTED' : 'OPEN NOW'}
                </span>
              </div>
            </div>

            {error && (
              <div role="alert" className="mb-4 bg-[#E72B83]/15 border border-[#E72B83]/40 text-[#E72B83] rounded-xl p-3 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
            {successMsg && (
              <div role="status" className="mb-4 bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 rounded-xl p-3 text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Match & Batting Info */}
            <div className="bg-[#262830] rounded-xl p-3.5 sm:p-4 mb-5 sm:mb-6 flex flex-wrap items-center justify-between text-xs gap-3">
              <div>
                <div className="text-[#9699A3]">Active Match</div>
                <div className="font-bold text-white mt-0.5">{activeMatch.team1.shortName} vs {activeMatch.team2.shortName} ({activeMatch.format})</div>
              </div>
              <div className="text-right">
                <div className="text-[#9699A3]">Batting Team</div>
                <div className="font-bold text-[#00B8C7] mt-0.5">{currInn.teamName} (Innings {activeMatch.currentInnings})</div>
              </div>
              <div className="text-right">
                <div className="text-[#9699A3]">Target Over</div>
                <div className="font-bold text-white font-mono mt-0.5">Over #{targetOver}</div>
              </div>
            </div>

            {/* Selection Buckets */}
            <div className="mb-6">
              <div className="text-xs font-semibold text-[#9699A3] mb-3">Select Run Range Bucket:</div>
              <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2.5 sm:gap-4" role="group" aria-label="Select run range bucket">
                {(['0-5', '6-10', '11+'] as RunBucket[]).map((bucket) => {
                  const isSelected = effectiveBucket === bucket;
                  const disabled = effectiveSubmitted || isOverLocked;

                  return (
                    <button
                      key={bucket}
                      type="button"
                      disabled={disabled}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectBucket(bucket)}
                      className={`p-3.5 sm:p-5 rounded-2xl border text-center transition-all flex flex-col items-center justify-center min-h-[76px] ${
                        isSelected
                          ? 'bg-[#7057B8] text-white border-[#7057B8] shadow-lg shadow-[#7057B8]/30 scale-[1.02]'
                          : 'bg-[#17181D] hover:bg-[#262830] text-[#F2F2F4] border-[#262830]'
                      } ${disabled ? 'opacity-70 cursor-not-allowed' : ''}`}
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
            {effectiveSubmitted ? (
              <div className="bg-emerald-500/20 border border-emerald-500/40 rounded-xl p-4 flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  <div>
                    <div className="text-xs font-bold text-emerald-400">Prediction Locked & Submitted!</div>
                    <div className="text-xs text-[#9699A3]">Your choice: <span className="text-white font-bold font-mono">{effectiveBucket} runs</span> for Over #{targetOver}</div>
                  </div>
                </div>
                <span className="text-xs font-mono font-bold text-emerald-400 bg-[#17181D] px-3 py-1.5 rounded-lg">
                  Awaiting Result
                </span>
              </div>
            ) : apiConnected && !user ? (
              <button
                onClick={openAuthModal}
                className="w-full py-3.5 rounded-xl font-bold text-sm bg-[#7057B8] hover:bg-[#7057B8]/85 text-white shadow-xl flex items-center justify-center space-x-2"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In to Submit Prediction</span>
              </button>
            ) : isOverLocked ? (
              <div className="bg-amber-500/20 border border-amber-500/40 rounded-xl p-4 text-xs font-bold text-amber-400">
                Over #{targetOver} is locked (already started or match is not live).
              </div>
            ) : (
              <button
                disabled={!selectedBucket || submitting}
                onClick={() => void handleSubmitPrediction()}
                className={`w-full py-3.5 rounded-xl font-bold text-sm shadow-xl transition-all flex items-center justify-center space-x-2 ${
                  selectedBucket && !submitting
                    ? 'bg-[#00B8C7] hover:bg-[#00B8C7]/80 text-black shadow-[#00B8C7]/20 cursor-pointer'
                    : 'bg-[#262830] text-[#9699A3] cursor-not-allowed opacity-50'
                }`}
              >
                <span>{submitting ? 'Submitting...' : 'Submit Over Prediction'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Pending Predictions */}
          {apiConnected && serverPredictions.some((p) => p.status === 'submitted') && (
            <div className="bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-3">Pending Predictions</h3>
              <div className="space-y-2">
                {serverPredictions
                  .filter((p) => p.status === 'submitted')
                  .map((p) => (
                    <div key={p.id} className="bg-[#262830] rounded-xl p-3 flex items-center justify-between text-xs">
                      <span className="font-bold text-white">
                        Innings {p.innings} • Over #{p.over} — Bucket <span className="text-[#00B8C7] font-mono">{p.bucket}</span>
                      </span>
                      <span className="text-[10px] font-mono uppercase text-amber-400">Awaiting Over End</span>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Prediction History */}
          <div className="bg-[#202126] border border-[#262830] rounded-2xl p-4 sm:p-6 shadow-xl">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4">Past Over Predictions History</h3>
            {loadError && (
              <div role="alert" className="mb-3 bg-[#E72B83]/15 border border-[#E72B83]/40 text-[#E72B83] rounded-xl p-3 text-xs flex items-center justify-between gap-2">
                <span>{loadError}</span>
                <button
                  type="button"
                  onClick={() => setRetryTick((t) => t + 1)}
                  className="px-2.5 py-1 rounded-lg bg-[#E72B83]/20 hover:bg-[#E72B83]/30 font-bold"
                >
                  Retry
                </button>
              </div>
            )}
            {loading ? (
              <div role="status" className="text-xs text-[#9699A3]">Loading predictions...</div>
            ) : history.length > 0 ? (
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
            ) : (
              <div className="text-xs text-[#9699A3] italic">
                No settled predictions yet for this match. Submit a pick for Over #{targetOver} to start scoring!
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Scoring Rules */}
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
