import React, { useState, useEffect } from 'react';
import { User, Opportunity, AgentType } from '../types';
import { AGENT_CONFIG } from '../constants';
import { Briefcase, TrendingUp, CheckCircle, Clock, Calendar, Star, BookOpen, ExternalLink, ArrowRight, Sparkles } from 'lucide-react';
import { motion } from 'framer-motion';

interface EmployeeViewProps {
   user: User;
}

const EmployeeView: React.FC<EmployeeViewProps> = ({ user }) => {
   const [showAgentMsg, setShowAgentMsg] = useState(false);
   const [myOpps, setMyOpps] = useState<any[]>([]); // To be populated by real backend later
   const rmAgent = AGENT_CONFIG[AgentType.RM_SERVICE];

   useEffect(() => {
      // Simulate agent processing time
      const timer = setTimeout(() => setShowAgentMsg(true), 800);
      return () => clearTimeout(timer);
   }, []);

   return (
      <div className="space-y-5 pb-8">

         {/* Page header */}
         <div className="flex items-center justify-between">
            <div>
               <h2 className="text-base font-bold text-slate-800">Hello, {user.name.split(' ')[0]}</h2>
               <p className="text-[11px] text-slate-400 mt-0.5">Your daily performance brief.</p>
            </div>
            <div className="flex items-center space-x-1.5 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[12px] font-medium px-3 py-2 rounded-lg transition-colors">
               <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
               <span className="text-[12px] font-semibold text-slate-700">Top Performer</span>
            </div>
         </div>

         {/* RM Agent Insight */}
         <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: showAgentMsg ? 1 : 0, y: showAgentMsg ? 0 : 20 }}
            transition={{ duration: 0.5 }}
            className="bg-gradient-to-r from-blue-50 to-violet-50 border border-blue-100 rounded-xl p-4"
         >
            <div className="flex items-start space-x-3">
               <div className="w-7 h-7 rounded-lg bg-violet-100 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 text-violet-600" />
               </div>
               <div className="flex-1">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                     {rmAgent.name} Insight
                  </p>
                  <div className="text-[12.5px] text-slate-600 leading-relaxed space-y-1.5">
                     <p>
                        We understand your current assignment will end on the{' '}
                        <span className="font-semibold text-slate-800">30th of this month</span>.
                        Your skill as per TalentX is <span className="font-semibold text-slate-800">Java</span>.
                     </p>
                     <p>
                        We suggest you upskill yourself on{' '}
                        <span className="text-violet-600 font-semibold bg-violet-50 px-1 rounded border border-violet-100">Java Spring Boot</span>
                        {' '}and{' '}
                        <span className="text-violet-600 font-semibold bg-violet-50 px-1 rounded border border-violet-100">Java Servlets</span>
                        {' '}so that you can take up some of the upcoming opportunities within the org.
                     </p>
                     <p className="flex items-center pt-0.5">
                        The link to learn these skill set is
                        <a href="#" className="ml-1.5 inline-flex items-center text-blue-600 font-semibold hover:underline bg-blue-50 px-2 py-0.5 rounded border border-blue-100 text-[12px]">
                           <span>Udemy/JavaPath</span>
                           <ExternalLink className="w-3 h-3 ml-1" />
                        </a>
                     </p>
                  </div>
                  <div className="mt-3 flex items-center space-x-3">
                     <button className="flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold px-4 py-2 rounded-lg transition-colors">
                        <BookOpen className="w-3 h-3" />
                        <span>View Learning Path</span>
                     </button>
                     <a href="#" className="flex items-center border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[12px] font-medium px-3 py-2 rounded-lg transition-colors">
                        Explore Opportunities <ArrowRight className="w-3 h-3 ml-1" />
                     </a>
                  </div>
               </div>
            </div>
         </motion.div>

         {/* Stats grid */}
         <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

            {/* Utilization Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-4">
               <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Current Utilization</p>
               <p className="text-2xl font-bold text-slate-900 leading-none">10%</p>
               <div className="flex items-center space-x-1.5 mt-1">
                  <Clock className="w-3 h-3 text-amber-500" />
                  <p className="text-[10.5px] text-amber-600 font-semibold">On Bench</p>
               </div>
               <div className="w-full bg-slate-100 h-1 rounded-full mt-3 overflow-hidden">
                  <div className="bg-emerald-500 h-full rounded-full" style={{ width: '10%' }} />
               </div>
               <p className="text-[10.5px] text-slate-400 mt-2">Orchestrator is matching you to demand.</p>
            </div>

            {/* Skills Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-4">
               <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-3">Verified Skills</p>
               <div className="flex flex-wrap gap-1.5">
                  {['Java', 'System Design', 'SQL'].map(skill => (
                     <span key={skill} className="text-[10.5px] font-semibold px-2 py-1 rounded-md border bg-slate-50 text-slate-700 border-slate-200">
                        {skill}
                     </span>
                  ))}
                  <span className="text-[10.5px] font-semibold px-2 py-1 rounded-md border border-dashed border-slate-300 text-slate-400 hover:text-slate-600 hover:border-slate-400 cursor-pointer transition-colors">
                     + Add
                  </span>
               </div>
               <div className="mt-4 pt-3 border-t border-slate-100">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Recommended Upskilling</p>
                  <div className="flex items-center justify-between p-2.5 bg-blue-50 rounded-lg border border-blue-100">
                     <div className="flex items-center space-x-2">
                        <div className="w-6 h-6 rounded-md bg-blue-100 flex items-center justify-center text-blue-600">
                           <TrendingUp className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-[12.5px] font-semibold text-slate-800">Spring Boot</span>
                     </div>
                     <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-blue-600 text-white border-blue-600">Required</span>
                  </div>
               </div>
            </div>

            {/* Matches Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-4">
               <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-3">Matches</p>
               {myOpps.length === 0 ? (
                  <p className="text-[12.5px] text-slate-400 text-center py-4">No matches yet.</p>
               ) : (
                  <div className="space-y-2">
                     {myOpps.map(opp => (
                        <div key={opp.id} className="p-3 bg-slate-50 rounded-lg hover:bg-blue-50 transition-colors cursor-pointer border border-slate-100">
                           <div className="flex justify-between items-start mb-1">
                              <span className="text-[12.5px] font-semibold text-slate-800">{opp.project}</span>
                              <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-slate-50 text-slate-500 border-slate-200">{opp.client}</span>
                           </div>
                           <div className="flex items-center text-[10.5px] text-slate-400 mt-1.5">
                              <Calendar className="w-3 h-3 mr-1" /> Starts {opp.startDate}
                           </div>
                           <div className="mt-2 text-[10.5px] text-emerald-600 flex items-center font-semibold">
                              <CheckCircle className="w-3 h-3 mr-1" /> 95% Match Score
                           </div>
                        </div>
                     ))}
                  </div>
               )}
            </div>

         </div>
      </div>
   );
};

export default EmployeeView;
