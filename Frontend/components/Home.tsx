import React, { useEffect, useState } from 'react';
import { motion, useScroll, useTransform, AnimatePresence } from 'framer-motion';
import { Activity, ArrowRight, Zap, Globe, Cpu, ShieldCheck, TrendingUp, Users, Sparkles, PlayCircle, ChevronRight, Bot, Target, Layers, Database, LockKeyhole, BarChart3, CheckCircle2 } from 'lucide-react';
import WorkForgeMark from './WorkForgeMark';

interface HomeProps {
  onEnter: () => void;
}

const Home: React.FC<HomeProps> = ({ onEnter }) => {
  const { scrollY } = useScroll();
  const opacity = useTransform(scrollY, [0, 300], [1, 0]);
  const y = useTransform(scrollY, [0, 300], [0, 50]);

  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const features = [
    { icon: <Globe className="text-blue-500" />, title: "Global Data Mesh", desc: "Unified control plane reading from SAP S/4, SuccessFactors, and TalentX in real-time." },
    { icon: <Cpu className="text-indigo-500" />, title: "Agentic AI Swarm", desc: "7 specialized agents (Margin, Capacity, Compliance) working concurrently to solve staffing gaps." },
    { icon: <Activity className="text-emerald-500" />, title: "Autonomous Execution", desc: "Writes approved actions back to enterprise systems automatically. Staffs projects in seconds." },
    { icon: <ShieldCheck className="text-rose-500" />, title: "Compliance Guardrails", desc: "Enforces labor laws, visa expiries, and MSA terms proactively without human intervention." },
    { icon: <TrendingUp className="text-amber-500" />, title: "Margin Optimization", desc: "Proactively swaps resources and modulates rates to maintain and exceed profitability targets." },
    { icon: <Users className="text-purple-500" />, title: "Talent Mobility", desc: "Predicts skill gaps utilizing market data and triggers tailored upskilling paths automatically." }
  ];

  const workflowSteps = [
    { icon: <Database />, label: "Data Ingestion", desc: "Real-time sync with SAP/HRIS" },
    { icon: <Bot />, label: "Agentic Analysis", desc: "Swarm logic evaluates 10k+ vectors" },
    { icon: <Zap />, label: "Autonomous Action", desc: "Resolves gaps & executes booking" }
  ];

  return (
    <div className="relative min-h-screen w-full bg-slate-50 text-slate-900 overflow-hidden flex flex-col font-sans selection:bg-blue-200 selection:text-blue-900">

      {/* Dynamic Background */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[120vw] h-[800px] bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-blue-100/60 via-indigo-50/30 to-transparent opacity-80 blur-3xl"></div>
        <div className="absolute top-[20%] -left-[10%] w-[600px] h-[600px] bg-purple-200/40 mix-blend-multiply rounded-full filter blur-[100px] opacity-50 animate-blob"></div>
        <div className="absolute top-[10%] -right-[10%] w-[600px] h-[600px] bg-blue-200/40 mix-blend-multiply rounded-full filter blur-[100px] opacity-50 animate-blob animation-delay-2000"></div>
        {/* Subtle Grid overlay */}
        <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0MCIgaGVpZ2h0PSI0MCI+CgkJPHBhdGggZD0iTTAgMGg0MHY0MEgweiIgZmlsbD0ibm9uZSIvPgoJCTxwYXRoIGQ9Ik0wIDEwaDQwTTEwIDB2NDAiIHN0cm9rZT0icmdiYSgwLDAsMCwwLjAyKSIgc3Ryb2tlLXdpZHRoPSIxIi8+Cjwvc3ZnPg==')] opacity-[0.6]"></div>
      </div>

      {/* Modern Header */}
      <header className={`fixed top-0 w-full z-50 transition-all duration-300 ${scrolled ? 'bg-white/80 backdrop-blur-lg border-b border-slate-200/50 shadow-sm py-3' : 'bg-transparent py-5'}`}>
        <div className="max-w-7xl mx-auto px-6 md:px-12 flex justify-between items-center">
          <div className="flex items-center cursor-pointer" onClick={onEnter}>
            <WorkForgeMark theme="light" size={22} />
          </div>

          <nav className="hidden md:flex items-center space-x-8">
            <a href="#features" className="text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors">Features</a>
            <a href="#workflow" className="text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors">How it Works</a>
            <a href="#security" className="text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors">Security</a>
          </nav>

          <div className="flex items-center space-x-4">
            <button className="hidden sm:block text-sm font-semibold text-slate-600 hover:text-slate-900 transition-colors">
              Documentation
            </button>
            <button
              onClick={onEnter}
              className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold shadow-lg shadow-slate-900/20 hover:shadow-xl hover:shadow-slate-900/30 transition-all hover:-translate-y-0.5 border border-slate-800"
            >
              Launch Control Plane
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="relative z-10 flex-col items-center pt-32 pb-20 overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 md:px-12 grid grid-cols-1 lg:grid-cols-2 gap-16 items-center min-h-[70vh]">

          {/* Hero Content */}
          <motion.div
            initial={{ opacity: 0, x: -40 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            className="flex flex-col items-start text-left"
          >
            <div className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-full bg-blue-50 border border-blue-100/50 text-blue-700 text-xs font-bold uppercase tracking-wide mb-8 shadow-sm">
              <Sparkles className="w-3.5 h-3.5 fill-blue-500" />
              <span>The Next Era of Resource Management</span>
            </div>

            <h1 className="text-4xl md:text-5xl lg:text-6xl font-black tracking-tighter mb-6 text-slate-900 leading-[1.1] drop-shadow-sm">
              Autonomous <br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600">Workforce</span> <br />
              Orchestration.
            </h1>

            <p className="text-lg md:text-xl text-slate-600 max-w-xl mb-10 leading-relaxed font-medium">
              Transform from reactive, manual planning to dynamic, agentic execution. AI that aligns your people, projects, and margins in real-time.
            </p>

            <div className="flex flex-col sm:flex-row items-center space-y-4 sm:space-y-0 sm:space-x-5 w-full sm:w-auto">
              <button
                onClick={onEnter}
                className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white text-base font-bold shadow-xl shadow-blue-500/30 flex items-center justify-center group hover:shadow-2xl hover:shadow-blue-500/40 transition-all hover:-translate-y-1"
              >
                Access Platform
                <ArrowRight className="ml-2 w-5 h-5 group-hover:translate-x-1.5 transition-transform" />
              </button>
              <button className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-white border border-slate-200 text-slate-700 font-bold shadow-sm hover:bg-slate-50 transition-all text-base flex items-center justify-center group">
                <PlayCircle className="w-5 h-5 mr-2 text-slate-400 group-hover:text-blue-500 transition-colors" />
                Watch Demo
              </button>
            </div>

            <div className="mt-12 flex items-center space-x-6 text-sm font-semibold text-slate-500">
              <span className="flex items-center"><CheckCircle2 className="w-4 h-4 mr-2 text-emerald-500" /> SOC2 Compliant</span>
              <span className="flex items-center"><CheckCircle2 className="w-4 h-4 mr-2 text-emerald-500" /> 99.99% Uptime</span>
            </div>
          </motion.div>

          {/* Hero Visual */}
          <motion.div
            style={{ opacity, y }}
            className="hidden lg:flex relative h-full items-center justify-center"
          >
            <div className="relative w-full max-w-lg aspect-square">
              {/* Abstract visualization of the Orchestrator */}
              <div className="absolute inset-0 bg-gradient-to-tr from-blue-100 to-indigo-50 rounded-full blur-3xl opacity-50 animate-pulse"></div>

              {/* Center Node */}
              <div className="absolute inset-0 m-auto w-32 h-32 bg-white rounded-full shadow-2xl border-4 border-slate-50 flex items-center justify-center z-20 animate-float">
                <img src={logoUrl} alt="Core" className="w-16 h-16 object-contain" />
              </div>

              {/* Orbiting Nodes */}
              <div className="absolute inset-0 m-auto w-[28rem] h-[28rem] rounded-full border border-slate-200/50 border-dashed animate-[spin_40s_linear_infinite]">
                <div className="absolute -top-4 left-1/2 -translate-x-1/2 w-16 h-16 bg-white rounded-2xl shadow-lg border border-slate-100 flex items-center justify-center text-blue-500 animate-[spin_40s_linear_infinite_reverse]">
                  <Bot size={28} />
                </div>
                <div className="absolute top-1/2 -right-4 -translate-y-1/2 w-16 h-16 bg-white rounded-2xl shadow-lg border border-slate-100 flex items-center justify-center text-emerald-500 animate-[spin_40s_linear_infinite_reverse]">
                  <Activity size={28} />
                </div>
                <div className="absolute -bottom-4 left-1/2 -translate-x-1/2 w-16 h-16 bg-white rounded-2xl shadow-lg border border-slate-100 flex items-center justify-center text-rose-500 animate-[spin_40s_linear_infinite_reverse]">
                  <Users size={28} />
                </div>
                <div className="absolute top-1/2 -left-4 -translate-y-1/2 w-16 h-16 bg-white rounded-2xl shadow-lg border border-slate-100 flex items-center justify-center text-amber-500 animate-[spin_40s_linear_infinite_reverse]">
                  <TrendingUp size={28} />
                </div>
              </div>

              {/* Inner Orbit */}
              <div className="absolute inset-0 m-auto w-[18rem] h-[18rem] rounded-full border border-blue-100 border-dashed animate-[spin_20s_linear_infinite_reverse]">
                <div className="absolute -bottom-3 left-1/4 w-12 h-12 bg-white rounded-xl shadow-md border border-slate-100 flex items-center justify-center text-purple-500 animate-[spin_20s_linear_infinite]">
                  <Database size={20} />
                </div>
                <div className="absolute -top-3 right-1/4 w-12 h-12 bg-white rounded-xl shadow-md border border-slate-100 flex items-center justify-center text-indigo-500 animate-[spin_20s_linear_infinite]">
                  <ShieldCheck size={20} />
                </div>
              </div>
            </div>
          </motion.div>

        </div>
      </main>


      {/* Workflow Visualization */}
      <section id="workflow" className="py-24 relative z-10 bg-slate-50">
        <div className="max-w-7xl mx-auto px-6 md:px-12">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-3xl md:text-4xl font-black text-slate-900 mb-4">How WorkForge Works</h2>
            <p className="text-lg text-slate-600 font-medium">A continuous loop of ingestion, analysis, and execution operating 24/7 without manual bottlenecks.</p>
          </div>

          <div className="relative">
            {/* Connecting Line */}
            <div className="hidden md:block absolute top-1/2 left-0 w-full h-1 bg-gradient-to-r from-blue-200 via-indigo-200 to-purple-200 -translate-y-1/2 z-0"></div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative z-10">
              {workflowSteps.map((step, i) => (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.2 }}
                  key={i}
                  className="bg-white rounded-3xl p-8 shadow-xl shadow-slate-200/50 border border-slate-100 flex flex-col items-center text-center hover:-translate-y-2 transition-transform duration-300"
                >
                  <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mb-6 shadow-inner">
                    {React.cloneElement(step.icon as React.ReactElement<any>, { size: 32 })}
                  </div>
                  <h3 className="text-xl font-bold text-slate-900 mb-2">{step.label}</h3>
                  <p className="text-slate-500 font-medium">{step.desc}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section id="features" className="py-24 bg-white relative z-10">
        <div className="max-w-7xl mx-auto px-6 md:px-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-16">
            <div className="max-w-2xl">
              <h2 className="text-3xl md:text-4xl font-black text-slate-900 mb-4">Enterprise-Grade Intelligence</h2>
              <p className="text-lg text-slate-600 font-medium">Everything you need to orchestrate a global workforce at scale, built on a foundation of secure agentic AI.</p>
            </div>
            <button onClick={onEnter} className="mt-6 md:mt-0 flex items-center text-blue-600 font-bold hover:text-blue-700 transition-colors">
              View full feature list <ChevronRight className="w-4 h-4 ml-1" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 w-full">
            {features.map((feature, i) => (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-50px" }}
                transition={{ delay: (i % 3) * 0.1 }}
                key={i}
                className="p-8 rounded-3xl bg-slate-50 border border-slate-100 hover:bg-white hover:shadow-xl hover:shadow-slate-200/50 hover:border-slate-200 transition-all duration-300 group flex flex-col"
              >
                <div className="w-12 h-12 rounded-2xl bg-white flex items-center justify-center mb-6 shadow-sm border border-slate-100 group-hover:scale-110 transition-transform">
                  {React.cloneElement(feature.icon as React.ReactElement<any>, { size: 24 })}
                </div>
                <h3 className="text-lg font-bold mb-3 text-slate-900 tracking-tight">{feature.title}</h3>
                <p className="text-slate-600 font-medium leading-relaxed text-sm flex-1">{feature.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 relative z-10">
        <div className="max-w-5xl mx-auto px-6 md:px-12">
          <div className="bg-slate-900 rounded-[3rem] p-12 md:p-20 text-center relative overflow-hidden shadow-2xl">
            {/* Decorative background elements */}
            <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500 rounded-full mix-blend-screen filter blur-[80px] opacity-40"></div>
            <div className="absolute bottom-0 left-0 w-64 h-64 bg-purple-500 rounded-full mix-blend-screen filter blur-[80px] opacity-40"></div>

            <div className="relative z-10">
              <h2 className="text-3xl md:text-5xl font-black text-white mb-6 tracking-tight">Ready to orchestrate?</h2>
              <p className="text-slate-300 text-lg md:text-xl font-medium max-w-2xl mx-auto mb-10">Join leading enterprises in the shift to autonomous capacity planning and fulfillment.</p>
              <button
                onClick={onEnter}
                className="px-10 py-4 rounded-2xl bg-white text-slate-900 text-lg font-bold shadow-xl hover:scale-105 transition-transform"
              >
                Launch Interactive Demo
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 pt-16 pb-8 relative z-10">
        <div className="max-w-7xl mx-auto px-6 md:px-12">
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-8 mb-16">
            <div className="col-span-2 lg:col-span-2">
              <div className="mb-6">
                <WorkForgeMark theme="light" size={24} />
              </div>
              <p className="text-slate-500 text-sm font-medium max-w-xs mb-6">
                The intelligent control plane for global workforce orchestration. Empowering enterprises with agentic AI.
              </p>
              <div className="flex space-x-4">
                {/* Social Placeholders */}
                <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 hover:text-blue-500 hover:bg-blue-50 cursor-pointer transition-colors"><Globe size={18} /></div>
                <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 hover:text-blue-500 hover:bg-blue-50 cursor-pointer transition-colors"><Users size={18} /></div>
              </div>
            </div>
            <div>
              <h4 className="font-bold text-slate-900 mb-4">Product</h4>
              <ul className="space-y-3 text-sm font-medium text-slate-500">
                <li><a href="#" className="hover:text-blue-600 transition-colors">Agents</a></li>
                <li><a href="#" className="hover:text-blue-600 transition-colors">Integrations</a></li>
                <li><a href="#" className="hover:text-blue-600 transition-colors">Security</a></li>
                <li><a href="#" className="hover:text-blue-600 transition-colors">Pricing</a></li>
              </ul>
            </div>
            <div>
              <h4 className="font-bold text-slate-900 mb-4">Resources</h4>
              <ul className="space-y-3 text-sm font-medium text-slate-500">
                <li><a href="#" className="hover:text-blue-600 transition-colors">Documentation</a></li>
                <li><a href="#" className="hover:text-blue-600 transition-colors">API Reference</a></li>
                <li><a href="#" className="hover:text-blue-600 transition-colors">Case Studies</a></li>
                <li><a href="#" className="hover:text-blue-600 transition-colors">Blog</a></li>
              </ul>
            </div>
            <div>
              <h4 className="font-bold text-slate-900 mb-4">Company</h4>
              <ul className="space-y-3 text-sm font-medium text-slate-500">
                <li><a href="#" className="hover:text-blue-600 transition-colors">About Us</a></li>
                <li><a href="#" className="hover:text-blue-600 transition-colors">Careers</a></li>
                <li><a href="#" className="hover:text-blue-600 transition-colors">Contact</a></li>
                <li><a href="#" className="hover:text-blue-600 transition-colors">Partners</a></li>
              </ul>
            </div>
          </div>
          <div className="flex flex-col md:flex-row items-center justify-between pt-8 border-t border-slate-100 text-sm font-medium text-slate-400">
            <p>© 2026 ITC Infotech. All rights reserved.</p>
            <div className="flex space-x-6 mt-4 md:mt-0">
              <a href="#" className="hover:text-slate-600">Privacy Policy</a>
              <a href="#" className="hover:text-slate-600">Terms of Service</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default Home;