import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { Activity, Shield, Users, Clock, Award, CheckCircle2, ChevronRight, Layers, Target } from 'lucide-react';

export const MatchCentre: React.FC = () => {
  const { activeMatch, wsStatus, lastSeq, apiConnected } = useApp();
  const [selectedInnings, setSelectedInnings] = useState<1 | 2>(activeMatch.currentInnings);

  useEffect(() => {
    setSelectedInnings(activeMatch.currentInnings);
  }, [activeMatch.id, activeMatch.currentInnings]);

  const inn = selectedInnings === 1 ? activeMatch.innings1 : activeMatch.innings2;
  const inningsHighlights =
    selectedInnings === 1
      ? activeMatch.inningsSummaries?.innings1
      : activeMatch.inningsSummaries?.innings2;

  return (
    <div className="p-4 sm:p-6 space-y-5 sm:space-y-6 max-w-full min-w-0">
      {/* Match Header Info */}
      <div className="bg-[#202126] border border-[#262830] rounded-2xl p-4 sm:p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5 sm:mb-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="text-xs font-bold px-2.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400">
                {activeMatch.status.toUpperCase()}
              </span>
              <span className="text-xs text-[#9699A3]">• {activeMatch.series}</span>
              {apiConnected && (
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#17181D] text-[#00B8C7] border border-[#262830]">
                  WS: {wsStatus.toUpperCase()} • seq #{lastSeq}
                </span>
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-black text-white">{activeMatch.title}</h1>
            <p className="text-xs text-[#9699A3] mt-1">{activeMatch.venue}</p>
          </div>

          {/* Innings Tabs */}
          <div role="tablist" aria-label="Select innings" className="flex flex-wrap items-center bg-[#17181D] p-1 rounded-xl border border-[#262830] self-start md:self-auto">
            <button
              type="button"
              role="tab"
              aria-selected={selectedInnings === 1}
              onClick={() => setSelectedInnings(1)}
              className={`px-3 sm:px-4 py-2 rounded-lg text-xs font-bold transition-all ${selectedInnings === 1 ? 'bg-[#7057B8] text-white shadow' : 'text-[#9699A3] hover:text-white'}`}
            >
              {activeMatch.team1.name} (1st Inn)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectedInnings === 2}
              onClick={() => setSelectedInnings(2)}
              className={`px-3 sm:px-4 py-2 rounded-lg text-xs font-bold transition-all ${selectedInnings === 2 ? 'bg-[#7057B8] text-white shadow' : 'text-[#9699A3] hover:text-white'}`}
            >
              {activeMatch.team2.name} (2nd Inn)
            </button>
          </div>
        </div>

        {/* Score Summary Box */}
        <div className="bg-[#262830] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3 sm:space-x-4">
            <div className="text-2xl sm:text-3xl" aria-hidden="true">{selectedInnings === 1 ? activeMatch.team1.flag : activeMatch.team2.flag}</div>
            <div>
              <div className="text-sm font-bold text-white">{inn.teamName}</div>
              <div className="text-xl sm:text-2xl font-mono font-black text-[#00B8C7]">
                {inn.score}/{inn.wickets} <span className="text-xs text-[#9699A3] font-normal">({inn.overs} Overs)</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#9699A3]">
            <div>Run Rate: <span className="text-white font-bold font-mono">{inn.runRate} RPO</span></div>
            {inn.target && <div>Target: <span className="text-white font-bold font-mono">{inn.target}</span></div>}
            {inn.requiredRunRate && <div>Req RR: <span className="text-[#E72B83] font-bold font-mono">{inn.requiredRunRate} RPO</span></div>}
          </div>
        </div>
      </div>

      {/* G2: AI Innings Summary (3 Highlights) when innings completes */}
      {inningsHighlights && inningsHighlights.length > 0 && (
        <div className="bg-gradient-to-r from-[#7057B8]/20 to-[#202126] border border-[#7057B8]/40 rounded-2xl p-5 shadow-xl">
          <div className="flex items-center space-x-2 mb-3">
            <Award className="w-4 h-4 text-[#00B8C7]" />
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">
              AI Innings {selectedInnings} Summary — Key Highlights
            </h3>
          </div>
          <ul className="space-y-1.5 text-xs text-[#F2F2F4] list-disc list-inside">
            {inningsHighlights.slice(0, 3).map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Batting Scorecard Table with Extras & Total */}
      <div className="bg-[#202126] border border-[#262830] rounded-2xl p-4 sm:p-6 shadow-xl">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4">Batting Scorecard</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-left text-xs">
            <caption className="sr-only">{inn.teamName} batting scorecard</caption>
            <thead>
              <tr className="border-b border-[#262830] text-[#9699A3]">
                <th scope="col" className="pb-3 font-semibold">BATTER</th>
                <th scope="col" className="pb-3 font-semibold">STATUS</th>
                <th scope="col" className="pb-3 font-semibold text-right">R</th>
                <th scope="col" className="pb-3 font-semibold text-right">B</th>
                <th scope="col" className="pb-3 font-semibold text-right">4s</th>
                <th scope="col" className="pb-3 font-semibold text-right">6s</th>
                <th scope="col" className="pb-3 font-semibold text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#262830]">
              {inn.batters.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-[#9699A3] italic">
                    No batters recorded yet in this innings.
                  </td>
                </tr>
              ) : inn.batters.map((b) => (
                <tr key={b.id} className="hover:bg-[#262830]/50 transition-colors">
                  <td className="py-3 font-bold text-white">{b.name}</td>
                  <td className="py-3 text-[#9699A3]">{b.isOut ? b.outDescription : <span className="text-emerald-400 font-semibold">Not out</span>}</td>
                  <td className="py-3 text-right font-mono font-bold text-white">{b.runs}</td>
                  <td className="py-3 text-right font-mono text-[#9699A3]">{b.balls}</td>
                  <td className="py-3 text-right font-mono text-[#9699A3]">{b.fours}</td>
                  <td className="py-3 text-right font-mono text-[#9699A3]">{b.sixes}</td>
                  <td className="py-3 text-right font-mono text-[#00B8C7]">{b.strikeRate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Extras & Total Row */}
        <div className="mt-4 pt-4 border-t border-[#262830] flex flex-col sm:flex-row items-center justify-between text-xs gap-3">
          <div className="text-[#9699A3]">
            <span className="font-bold text-white">Extras: </span>
            <span>{inn.extras.total}</span> (w {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb {inn.extras.legByes})
          </div>
          <div className="bg-[#262830] px-4 py-2 rounded-xl border border-[#262830] flex items-center space-x-3 font-mono font-bold">
            <span className="text-white">TOTAL:</span>
            <span className="text-[#00B8C7] text-sm">{inn.score}/{inn.wickets}</span>
            <span className="text-[#9699A3] font-normal text-[11px]">({inn.overs} Ov)</span>
          </div>
        </div>
      </div>

      {/* Bowling Scorecard Table */}
      <div className="bg-[#202126] border border-[#262830] rounded-2xl p-4 sm:p-6 shadow-xl">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4">Bowling Analysis</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[400px] text-left text-xs">
            <caption className="sr-only">Bowling analysis for {inn.teamName} innings</caption>
            <thead>
              <tr className="border-b border-[#262830] text-[#9699A3]">
                <th scope="col" className="pb-3 font-semibold">BOWLER</th>
                <th scope="col" className="pb-3 font-semibold text-right">O</th>
                <th scope="col" className="pb-3 font-semibold text-right">M</th>
                <th scope="col" className="pb-3 font-semibold text-right">R</th>
                <th scope="col" className="pb-3 font-semibold text-right">W</th>
                <th scope="col" className="pb-3 font-semibold text-right">ECON</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#262830]">
              {inn.bowlers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[#9699A3] italic">
                    No bowling figures recorded yet in this innings.
                  </td>
                </tr>
              ) : inn.bowlers.map((bw) => (
                <tr key={bw.id} className="hover:bg-[#262830]/50 transition-colors">
                  <td className="py-3 font-bold text-white">{bw.name}</td>
                  <td className="py-3 text-right font-mono text-[#9699A3]">{bw.overs}</td>
                  <td className="py-3 text-right font-mono text-[#9699A3]">{bw.maidens}</td>
                  <td className="py-3 text-right font-mono text-[#9699A3]">{bw.runsConceded}</td>
                  <td className="py-3 text-right font-mono font-bold text-[#E72B83]">{bw.wickets}</td>
                  <td className="py-3 text-right font-mono text-[#00B8C7]">{bw.economy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fall of Wickets & Partnerships Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Fall of Wickets */}
        <div className="bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4 flex items-center space-x-2">
            <Layers className="w-4 h-4 text-[#E72B83]" />
            <span>Fall of Wickets</span>
          </h3>
          {inn.fallOfWickets.length > 0 ? (
            <div className="space-y-2.5">
              {inn.fallOfWickets.map((fw) => (
                <div key={fw.wicketNumber} className="flex items-center justify-between bg-[#262830] px-3.5 py-2.5 rounded-xl text-xs">
                  <span className="font-bold text-white">
                    {fw.wicketNumber}-{fw.score} <span className="text-[#9699A3] font-normal">({fw.batterName}, {fw.over} ov)</span>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-[#9699A3] italic">No wickets fallen yet in this innings.</div>
          )}
        </div>

        {/* Partnerships */}
        <div className="bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4 flex items-center space-x-2">
            <Users className="w-4 h-4 text-[#00B8C7]" />
            <span>Key Partnerships</span>
          </h3>
          {inn.partnerships.length > 0 ? (
            <div className="space-y-2.5">
              {inn.partnerships.map((p, idx) => (
                <div key={idx} className="flex items-center justify-between bg-[#262830] px-3.5 py-2.5 rounded-xl text-xs">
                  <div>
                    <span className="font-bold text-white">{p.batter1} & {p.batter2}</span>
                    <div className="text-[10px]">
                      {selectedInnings === activeMatch.currentInnings && idx === inn.partnerships.length - 1 && inn.wickets < 10 ? (
                        <span className="text-emerald-400 font-semibold">Current Partnership (Unbeaten)</span>
                      ) : (
                        <span className="text-[#9699A3]">Wicket #{p.wicket}</span>
                      )}
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <span className="text-[#00B8C7] font-bold">{p.runs} runs</span>
                    <div className="text-[10px] text-[#9699A3]">({p.balls} balls)</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-[#9699A3] italic">Partnership data compiling...</div>
          )}
        </div>
      </div>

      {/* Ball by Ball commentary stream in reverse chronological order */}
      <div className="bg-[#202126] border border-[#262830] rounded-2xl p-6 shadow-xl">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4">Ball-by-Ball Live Commentary</h3>
        <div className="space-y-3">
          {inn.recentBalls.map((b, idx) => (
            <div key={idx} className="flex items-start space-x-4 p-3.5 rounded-xl bg-[#262830] border border-[#262830]">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-mono font-bold text-xs shrink-0 shadow ${b.isWicket ? 'bg-[#E72B83] text-white' : b.isSix ? 'bg-purple-600 text-white' : b.isBoundary ? 'bg-[#00B8C7] text-black font-bold' : 'bg-[#17181D] text-white'}`}>
                {b.overNumber}.{b.ballNumber}
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-bold text-white">{b.bowler} to {b.batter}</span>
                    {b.seq !== undefined && (
                      <span className="text-[9px] font-mono text-[#9699A3] bg-[#17181D] px-1.5 py-0.5 rounded">
                        #{b.seq}
                      </span>
                    )}
                    {b.commentarySource === 'groq' || b.commentarySource === 'gemini' ? (
                      <span className="text-[9px] font-bold text-[#00B8C7] bg-[#00B8C7]/15 border border-[#00B8C7]/30 px-1.5 py-0.5 rounded uppercase">
                        {b.commentarySource === 'groq' ? 'Groq AI' : 'Gemini AI'}
                      </span>
                    ) : b.commentarySource === 'template' ? (
                      <span
                        title="Provisional template commentary while AI commentary is queued or unavailable"
                        className="text-[9px] font-bold text-[#9699A3] bg-[#17181D] border border-[#262830] px-1.5 py-0.5 rounded uppercase"
                      >
                        Template
                      </span>
                    ) : null}
                  </div>
                  <span className="text-[10px] text-[#9699A3] font-mono font-bold px-2 py-0.5 rounded bg-[#17181D]">
                    {b.runs} {b.runs === 1 ? 'run' : 'runs'}
                  </span>
                </div>
                <p className="text-xs text-[#9699A3] mt-1 leading-relaxed">{b.commentary}</p>
              </div>
            </div>
          ))}
          {inn.recentBalls.length === 0 && (
            <div className="text-xs text-[#9699A3] italic py-3">No ball events recorded yet.</div>
          )}
        </div>
      </div>
    </div>
  );
};
