
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { DocType, Subject, DocumentRecord, AppState, Task } from './types';
import { INITIAL_SUBJECTS, COLORS, ICONS } from './constants';
import { geminiService } from './services/geminiService';

// --- Sub-components ---

const SubjectCard: React.FC<{ 
  subject: Subject; 
  count: number; 
  isActive: boolean;
  onClick: () => void;
}> = ({ subject, count, isActive, onClick }) => (
  <button 
    onClick={onClick}
    className={`flex flex-col items-center justify-center p-4 rounded-2xl transition-all duration-300 transform ${
      isActive ? 'scale-105 shadow-lg ring-2 ring-indigo-400' : 'hover:scale-102 hover:shadow-md'
    } ${subject.color} text-white min-w-[100px] h-[100px]`}
  >
    <i className={`fas ${subject.icon} text-2xl mb-2`}></i>
    <span className="text-xs font-bold uppercase tracking-wider truncate w-full px-1">{subject.name}</span>
    <span className="text-[10px] opacity-80 mt-1">{count} items</span>
  </button>
);

const DocumentCard: React.FC<{ 
  doc: DocumentRecord; 
  onView: (doc: DocumentRecord) => void;
  onDelete: (id: string) => void;
  onToggleImportant: (id: string) => void;
}> = ({ doc, onView, onDelete, onToggleImportant }) => (
  <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-4 mb-3 flex items-center justify-between hover:shadow-md transition-shadow cursor-pointer" onClick={() => onView(doc)}>
    <div className="flex items-center gap-4 flex-1 min-w-0">
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${doc.type === DocType.PDF ? 'bg-rose-50 text-rose-500' : 'bg-indigo-50 text-indigo-500'}`}>
        <i className={`fas ${doc.type === DocType.PDF ? 'fa-file-pdf' : 'fa-file-lines'} text-lg`}></i>
      </div>
      <div className="truncate">
        <h3 className="font-semibold text-slate-800 leading-tight truncate">{doc.title}</h3>
        <p className="text-xs text-slate-400 mt-1">
          {new Date(doc.createdAt).toLocaleDateString()} • {doc.type}
        </p>
      </div>
    </div>
    <div className="flex items-center gap-2">
      <button 
        onClick={(e) => { e.stopPropagation(); onToggleImportant(doc.id); }}
        className={`p-2 transition-colors ${doc.isImportant ? 'text-amber-400' : 'text-slate-200 hover:text-amber-200'}`}
      >
        <i className={`fa${doc.isImportant ? 's' : 'r'} fa-star`}></i>
      </button>
      <button 
        onClick={(e) => { e.stopPropagation(); onDelete(doc.id); }}
        className="p-2 text-slate-200 hover:text-rose-500 transition-colors"
      >
        <i className="fas fa-trash-can"></i>
      </button>
    </div>
  </div>
);

type Tab = 'home' | 'schedule' | 'important' | 'settings';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [activeSubjectId, setActiveSubjectId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  
  const [isAddingDoc, setIsAddingDoc] = useState(false);
  const [isAddingSubject, setIsAddingSubject] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<DocumentRecord | null>(null);
  
  const [newDocData, setNewDocData] = useState({ title: '', content: '', subjectId: '', type: DocType.NOTE });
  const [newSubjectData, setNewSubjectData] = useState({ name: '', color: COLORS[0], icon: ICONS[0] });
  const [newTaskText, setNewTaskText] = useState('');
  
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Monitor Connection
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Load from LocalStorage
  useEffect(() => {
    const saved = localStorage.getItem('studeflow_state');
    if (saved) {
      try {
        const parsed: AppState = JSON.parse(saved);
        setSubjects(parsed.subjects || INITIAL_SUBJECTS);
        setDocuments(parsed.documents || []);
        setTasks(parsed.tasks || []);
      } catch (e) {
        setSubjects(INITIAL_SUBJECTS);
        setDocuments([]);
        setTasks([]);
      }
    } else {
      setSubjects(INITIAL_SUBJECTS);
      setDocuments([]);
      setTasks([]);
    }
  }, []);

  // Sync to LocalStorage
  useEffect(() => {
    localStorage.setItem('studeflow_state', JSON.stringify({ subjects, documents, tasks }));
  }, [subjects, documents, tasks]);

  const filteredDocs = useMemo(() => {
    return documents.filter(doc => {
      const matchesSubject = activeSubjectId ? doc.subjectId === activeSubjectId : true;
      const matchesSearch = doc.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                             doc.content.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesImportant = activeTab === 'important' ? doc.isImportant : true;
      return matchesSubject && matchesSearch && matchesImportant;
    });
  }, [documents, activeSubjectId, searchQuery, activeTab]);

  const handleAddDocument = async () => {
    if (!newDocData.title || !newDocData.content) return;
    
    let targetSubjectId = newDocData.subjectId || activeSubjectId || (subjects.length > 0 ? subjects[0].id : 'uncategorized');
    let summary = "Summary unavailable (Offline)";

    if (isOnline) {
      setIsProcessingAI(true);
      if (!newDocData.subjectId && !activeSubjectId && subjects.length > 0) {
        const suggested = await geminiService.suggestSubject(newDocData.content, subjects);
        if (suggested) targetSubjectId = suggested;
      }
      summary = await geminiService.summarizeContent(newDocData.title, newDocData.content);
    }

    const newDoc: DocumentRecord = {
      id: Date.now().toString(),
      title: newDocData.title,
      content: newDocData.content,
      subjectId: targetSubjectId,
      type: newDocData.type,
      createdAt: Date.now(),
      summary,
      isImportant: false
    };
    setDocuments(prev => [newDoc, ...prev]);
    setNewDocData({ title: '', content: '', subjectId: '', type: DocType.NOTE });
    setIsAddingDoc(false);
    setIsProcessingAI(false);
  };

  const handleAddSubject = () => {
    if (!newSubjectData.name) return;
    const subject: Subject = {
      id: Date.now().toString(),
      name: newSubjectData.name,
      color: newSubjectData.color,
      icon: newSubjectData.icon
    };
    setSubjects(prev => [...prev, subject]);
    setNewSubjectData({ name: '', color: COLORS[0], icon: ICONS[0] });
    setIsAddingSubject(false);
  };

  const handleToggleImportant = (id: string) => {
    setDocuments(prev => prev.map(d => d.id === id ? { ...d, isImportant: !d.isImportant } : d));
  };

  const handleDeleteDocument = (id: string) => {
    if (confirm('Delete this document?')) {
      setDocuments(prev => prev.filter(d => d.id !== id));
      if (selectedDoc?.id === id) setSelectedDoc(null);
    }
  };

  const handleAddTask = () => {
    if (!newTaskText.trim()) return;
    const newTask: Task = { id: Date.now().toString(), text: newTaskText, completed: false };
    setTasks(prev => [newTask, ...prev]);
    setNewTaskText('');
  };

  const handleToggleTask = (id: string) => {
    setTasks(prev => prev.map(t => t.id === id ? { ...t, completed: !t.completed } : t));
  };

  const handleDeleteTask = (id: string) => {
    setTasks(prev => prev.filter(t => t.id !== id));
  };

  const handleResetData = () => {
    if (confirm('Are you sure you want to clear ALL data? This cannot be undone.')) {
      setSubjects(INITIAL_SUBJECTS);
      setDocuments([]);
      setTasks([]);
      localStorage.removeItem('studeflow_state');
      window.location.reload();
    }
  };

  const handleAskAI = async () => {
    if (!selectedDoc || !aiQuestion || !isOnline) return;
    setIsProcessingAI(true);
    const response = await geminiService.askAboutDocument(selectedDoc.content, aiQuestion);
    setAiResponse(response);
    setIsProcessingAI(false);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      setNewDocData(prev => ({ 
        ...prev, 
        title: file.name.split('.')[0],
        content: event.target?.result as string,
        type: DocType.PDF
      }));
    };
    reader.readAsText(file); 
  };

  return (
    <div className="max-w-md mx-auto min-h-screen bg-slate-50 flex flex-col relative pb-20 overflow-hidden">
      {/* Offline Banner */}
      {!isOnline && (
        <div className="bg-amber-500 text-white text-[10px] font-bold text-center py-1 uppercase tracking-widest z-[100]">
          Offline Mode • AI Features Disabled
        </div>
      )}

      {/* Dynamic Header */}
      <header className="p-6 pt-10 sticky top-0 z-10 glass border-b border-slate-200">
        <div className="flex items-center justify-between mb-6">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold text-slate-800 truncate">
              {activeTab === 'home' && 'My Study Space'}
              {activeTab === 'schedule' && 'Study Schedule'}
              {activeTab === 'important' && 'Starred Docs'}
              {activeTab === 'settings' && 'App Settings'}
            </h1>
            <p className="text-sm text-slate-500 truncate">
              {activeTab === 'home' && 'Welcome back, Scholar!'}
              {activeTab === 'schedule' && 'Keep track of academic goals.'}
              {activeTab === 'important' && 'Your vital materials.'}
              {activeTab === 'settings' && 'App configurations.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
             {!isOnline && <i className="fas fa-plane text-amber-500 text-sm"></i>}
             <button className="w-10 h-10 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-200">
              <i className="fas fa-user"></i>
            </button>
          </div>
        </div>

        {activeTab !== 'settings' && activeTab !== 'schedule' && (
          <div className="relative group">
            <i className="fas fa-search absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors"></i>
            <input 
              type="text" 
              placeholder="Search documents..." 
              className="w-full pl-11 pr-4 py-3 bg-white rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-100 transition-all text-sm"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto custom-scrollbar px-6 py-4">
        {activeTab === 'home' && (
          <>
            <section className="mb-8">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-bold text-slate-400 uppercase tracking-widest">Subjects</h2>
                <button 
                  onClick={() => setIsAddingSubject(true)}
                  className="text-xs font-bold text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full hover:bg-indigo-100 transition-colors"
                >
                  <i className="fas fa-plus mr-1"></i> Add Subject
                </button>
              </div>
              <div className="flex gap-4 overflow-x-auto pb-4 no-scrollbar">
                <button 
                  onClick={() => setActiveSubjectId(null)}
                  className={`flex flex-col items-center justify-center p-4 rounded-2xl transition-all duration-300 transform min-w-[100px] h-[100px] ${
                    !activeSubjectId ? 'bg-indigo-600 text-white shadow-lg scale-105' : 'bg-white border border-slate-100 text-slate-400'
                  }`}
                >
                  <i className="fas fa-grid-2 text-2xl mb-2"></i>
                  <span className="text-xs font-bold uppercase tracking-wider">All</span>
                </button>
                {subjects.map(subject => (
                  <SubjectCard 
                    key={subject.id} 
                    subject={subject} 
                    isActive={activeSubjectId === subject.id}
                    count={documents.filter(d => d.subjectId === subject.id).length}
                    onClick={() => setActiveSubjectId(subject.id)}
                  />
                ))}
              </div>
            </section>
            <section>
              <h2 className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-4">
                {activeSubjectId ? subjects.find(s => s.id === activeSubjectId)?.name : 'Recent'} Documents
              </h2>
              {filteredDocs.length === 0 ? (
                <EmptyState icon="fa-folder-open" text="No documents here yet." />
              ) : (
                filteredDocs.map(doc => (
                  <DocumentCard key={doc.id} doc={doc} onView={setSelectedDoc} onDelete={handleDeleteDocument} onToggleImportant={handleToggleImportant} />
                ))
              )}
            </section>
          </>
        )}

        {activeTab === 'schedule' && (
          <section className="animate-fade-in">
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100 mb-6">
              <div className="flex gap-2">
                <input 
                  type="text" 
                  placeholder="Add a new task..." 
                  className="flex-1 bg-slate-50 border-none rounded-xl p-3 text-sm focus:ring-2 focus:ring-indigo-100 outline-none"
                  value={newTaskText}
                  onChange={(e) => setNewTaskText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddTask()}
                />
                <button onClick={handleAddTask} className="w-12 h-12 bg-indigo-600 text-white rounded-xl flex items-center justify-center shadow-md">
                  <i className="fas fa-plus"></i>
                </button>
              </div>
            </div>
            
            <div className="space-y-3">
              {tasks.length === 0 ? (
                <EmptyState icon="fa-calendar-check" text="Your schedule is clear!" />
              ) : (
                tasks.map(task => (
                  <div key={task.id} className="bg-white p-4 rounded-xl border border-slate-100 flex items-center justify-between group">
                    <div className="flex items-center gap-3">
                      <button 
                        onClick={() => handleToggleTask(task.id)}
                        className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${task.completed ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-200'}`}
                      >
                        {task.completed && <i className="fas fa-check text-[10px]"></i>}
                      </button>
                      <span className={`text-sm ${task.completed ? 'text-slate-300 line-through' : 'text-slate-700 font-medium'}`}>{task.text}</span>
                    </div>
                    <button onClick={() => handleDeleteTask(task.id)} className="text-slate-200 hover:text-rose-500 transition-colors opacity-0 group-hover:opacity-100">
                      <i className="fas fa-xmark"></i>
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {activeTab === 'important' && (
          <section className="animate-fade-in">
            {filteredDocs.length === 0 ? (
              <EmptyState icon="fa-star" text="No starred documents yet." />
            ) : (
              filteredDocs.map(doc => (
                <DocumentCard key={doc.id} doc={doc} onView={setSelectedDoc} onDelete={handleDeleteDocument} onToggleImportant={handleToggleImportant} />
              ))
            )}
          </section>
        )}

        {activeTab === 'settings' && (
          <section className="animate-fade-in space-y-6">
            <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden">
              <div className="p-4 border-b border-slate-50 bg-slate-50/50">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest">Account & Storage</h3>
              </div>
              <div className="p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-500">
                      <i className="fas fa-database"></i>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-700">Storage Usage</p>
                      <p className="text-xs text-slate-400">Offline database size: ~{Math.round(JSON.stringify(documents).length / 1024)} KB</p>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between px-2">
                   <p className="text-sm text-slate-600">Connection Status</p>
                   <span className={`text-xs font-bold px-2 py-1 rounded-full ${isOnline ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}>
                      {isOnline ? 'Online' : 'Offline'}
                   </span>
                </div>
                <button 
                  onClick={handleResetData}
                  className="w-full py-3 px-4 bg-rose-50 text-rose-600 rounded-xl text-sm font-bold flex items-center justify-center gap-2 hover:bg-rose-100 transition-colors"
                >
                  <i className="fas fa-trash-arrow-up"></i> Clear All Data
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden">
              <div className="p-4 border-b border-slate-50 bg-slate-50/50">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest">About StudeFlow</h3>
              </div>
              <div className="p-6 text-center">
                <div className="w-16 h-16 bg-indigo-600 text-white rounded-3xl flex items-center justify-center text-2xl mx-auto mb-4 shadow-xl shadow-indigo-100">
                  <i className="fas fa-bolt"></i>
                </div>
                <h4 className="font-bold text-slate-800">Version 1.0.5</h4>
                <p className="text-xs text-slate-400 mt-1 mb-4">AI Student companion • Offline Ready</p>
                <p className="text-xs text-slate-500 leading-relaxed max-w-[200px] mx-auto">
                  Powered by Gemini Flash AI. Core organizer works fully offline.
                </p>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* FAB - Only on Home tab */}
      {activeTab === 'home' && (
        <button 
          onClick={() => setIsAddingDoc(true)}
          className="fixed bottom-24 right-6 w-14 h-14 bg-indigo-600 text-white rounded-full flex items-center justify-center shadow-xl shadow-indigo-300 z-20 hover:scale-110 transition-transform active:scale-95"
        >
          <i className="fas fa-plus text-xl"></i>
        </button>
      )}

      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 max-w-md mx-auto h-16 glass border-t border-slate-200 flex items-center justify-around px-6 z-20">
        <NavButton active={activeTab === 'home'} icon="fa-house" label="Home" onClick={() => setActiveTab('home')} />
        <NavButton active={activeTab === 'schedule'} icon="fa-calendar" label="Schedule" onClick={() => setActiveTab('schedule')} />
        <NavButton active={activeTab === 'important'} icon="fa-star" label="Important" onClick={() => setActiveTab('important')} />
        <NavButton active={activeTab === 'settings'} icon="fa-gear" label="Settings" onClick={() => setActiveTab('settings')} />
      </nav>

      {/* Modals */}
      <SubjectModal isOpen={isAddingSubject} onClose={() => setIsAddingSubject(false)} onAdd={handleAddSubject} data={newSubjectData} setData={setNewSubjectData} />
      <AddDocModal isOpen={isAddingDoc} onClose={() => setIsAddingDoc(false)} onAdd={handleAddDocument} data={newDocData} setData={setNewDocData} subjects={subjects} activeSubjectId={activeSubjectId} isProcessingAI={isProcessingAI} onFileUpload={handleFileUpload} isOnline={isOnline} />
      <ViewDocModal selectedDoc={selectedDoc} setSelectedDoc={setSelectedDoc} aiResponse={aiResponse} setAiResponse={setAiResponse} aiQuestion={aiQuestion} setAiQuestion={setAiQuestion} isProcessingAI={isProcessingAI} handleAskAI={handleAskAI} isOnline={isOnline} />

      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        @keyframes slide-up { from { transform: translateY(100%); } to { transform: translateY(0); } }
        @keyframes slide-left { from { transform: translateX(100%); } to { transform: translateX(0); } }
        @keyframes fade-in { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }
        .animate-slide-up { animation: slide-up 0.3s ease-out; }
        .animate-slide-left { animation: slide-left 0.3s ease-out; }
        .animate-fade-in { animation: fade-in 0.2s ease-out; }
      `}</style>
    </div>
  );
};

// --- Helper Components ---

const NavButton: React.FC<{ active: boolean; icon: string; label: string; onClick: () => void }> = ({ active, icon, label, onClick }) => (
  <button onClick={onClick} className={`flex flex-col items-center gap-1 transition-colors ${active ? 'text-indigo-600' : 'text-slate-400 hover:text-indigo-400'}`}>
    <i className={`fas ${icon}`}></i>
    <span className="text-[10px] font-bold">{label}</span>
  </button>
);

const EmptyState: React.FC<{ icon: string; text: string }> = ({ icon, text }) => (
  <div className="text-center py-12">
    <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4">
      <i className={`fas ${icon} text-slate-300 text-xl`}></i>
    </div>
    <p className="text-slate-400 text-sm italic">{text}</p>
  </div>
);

const SubjectModal: React.FC<{ isOpen: boolean; onClose: () => void; onAdd: () => void; data: any; setData: any }> = ({ isOpen, onClose, onAdd, data, setData }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl animate-fade-in">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-slate-800">New Subject</h2>
          <button onClick={onClose} className="text-slate-400 p-2"><i className="fas fa-times"></i></button>
        </div>
        <div className="space-y-6">
          <div>
            <label className="text-xs font-bold text-slate-400 uppercase mb-2 block">Name</label>
            <input type="text" placeholder="e.g. Physics II" className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl focus:ring-2 focus:ring-indigo-200 outline-none" value={data.name} onChange={(e) => setData({ ...data, name: e.target.value })} />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-400 uppercase mb-2 block">Color</label>
            <div className="flex flex-wrap gap-2">
              {COLORS.map(color => (
                <button key={color} onClick={() => setData({ ...data, color })} className={`w-8 h-8 rounded-full ${color} ${data.color === color ? 'ring-2 ring-offset-2 ring-indigo-500' : ''}`} />
              ))}
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-400 uppercase mb-2 block">Icon</label>
            <div className="grid grid-cols-5 gap-2">
              {ICONS.map(icon => (
                <button key={icon} onClick={() => setData({ ...data, icon })} className={`w-10 h-10 rounded-lg flex items-center justify-center border transition-all ${data.icon === icon ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 text-slate-400 border-slate-100'}`}>
                  <i className={`fas ${icon}`}></i>
                </button>
              ))}
            </div>
          </div>
          <button onClick={onAdd} disabled={!data.name} className="w-full py-4 bg-indigo-600 text-white rounded-xl font-bold shadow-lg shadow-indigo-100 disabled:opacity-50">Create Subject</button>
        </div>
      </div>
    </div>
  );
};

const AddDocModal: React.FC<{ isOpen: boolean; onClose: () => void; onAdd: () => void; data: any; setData: any; subjects: Subject[]; activeSubjectId: string | null; isProcessingAI: boolean; onFileUpload: any; isOnline: boolean }> = ({ isOpen, onClose, onAdd, data, setData, subjects, activeSubjectId, isProcessingAI, onFileUpload, isOnline }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end justify-center">
      <div className="bg-white w-full max-w-md rounded-t-3xl p-6 animate-slide-up shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-slate-800">Add New Document</h2>
          <button onClick={onClose} className="text-slate-400 p-2"><i className="fas fa-times"></i></button>
        </div>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => setData({ ...data, type: DocType.NOTE })} className={`p-3 rounded-xl border flex items-center justify-center gap-2 transition-colors ${data.type === DocType.NOTE ? 'border-indigo-600 bg-indigo-50 text-indigo-600' : 'border-slate-100 text-slate-500'}`}><i className="fas fa-pen-nib"></i> Note</button>
            <button onClick={() => document.getElementById('file-upload')?.click()} className={`p-3 rounded-xl border flex items-center justify-center gap-2 transition-colors ${data.type === DocType.PDF ? 'border-rose-600 bg-rose-50 text-rose-600' : 'border-slate-100 text-slate-500'}`}><i className="fas fa-file-pdf"></i> Upload PDF<input id="file-upload" type="file" className="hidden" accept=".pdf,.txt" onChange={onFileUpload} /></button>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-400 uppercase mb-2 block">Subject</label>
            <select className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl focus:ring-2 focus:ring-indigo-200 outline-none text-sm" value={data.subjectId || activeSubjectId || ''} onChange={(e) => setData({ ...data, subjectId: e.target.value })}>
              <option value="" disabled>Select a subject...</option>
              {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              {subjects.length === 0 && <option value="uncategorized">General</option>}
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-400 uppercase mb-2 block">Title</label>
            <input type="text" placeholder="Biology Lab Report..." className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl focus:ring-2 focus:ring-indigo-200 outline-none" value={data.title} onChange={(e) => setData({ ...data, title: e.target.value })} />
          </div>
          {data.type === DocType.NOTE && (
            <div>
              <label className="text-xs font-bold text-slate-400 uppercase mb-2 block">Content</label>
              <textarea rows={6} placeholder="Start typing your notes here..." className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl focus:ring-2 focus:ring-indigo-200 outline-none resize-none" value={data.content} onChange={(e) => setData({ ...data, content: e.target.value })}></textarea>
            </div>
          )}
          {data.type === DocType.PDF && data.content && <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl flex items-center gap-2 text-sm font-medium"><i className="fas fa-check-circle"></i> {data.title} ready for analysis</div>}
          <div className="pt-4">
            <button onClick={onAdd} disabled={isProcessingAI || !data.title || !data.content} className="w-full py-4 bg-indigo-600 text-white rounded-xl font-bold shadow-lg shadow-indigo-100 disabled:opacity-50 flex items-center justify-center gap-2">
              {isProcessingAI ? <><i className="fas fa-spinner fa-spin"></i> AI Summarizing...</> : isOnline ? <><i className="fas fa-magic"></i> Add Document</> : <><i className="fas fa-save"></i> Add (Summary Unavailable)</>}
            </button>
            {!isOnline && <p className="text-[10px] text-center text-slate-400 mt-2 font-medium">AI analysis requires internet connection</p>}
          </div>
        </div>
      </div>
    </div>
  );
};

const ViewDocModal: React.FC<{ selectedDoc: DocumentRecord | null; setSelectedDoc: any; aiResponse: string | null; setAiResponse: any; aiQuestion: string; setAiQuestion: any; isProcessingAI: boolean; handleAskAI: any; isOnline: boolean }> = ({ selectedDoc, setSelectedDoc, aiResponse, setAiResponse, aiQuestion, setAiQuestion, isProcessingAI, handleAskAI, isOnline }) => {
  if (!selectedDoc) return null;
  return (
    <div className="fixed inset-0 bg-white z-[60] flex flex-col animate-slide-left">
      <header className="p-4 border-b flex items-center justify-between bg-white sticky top-0">
        <button onClick={() => { setSelectedDoc(null); setAiResponse(null); setAiQuestion(''); }} className="p-2 text-slate-400"><i className="fas fa-arrow-left"></i></button>
        <h2 className="font-bold truncate px-4">{selectedDoc.title}</h2>
        <div className="w-10"></div>
      </header>
      <div className="flex-1 overflow-y-auto p-6 space-y-8 custom-scrollbar">
        <section className="bg-indigo-50 p-6 rounded-3xl relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 text-indigo-200"><i className="fas fa-sparkles text-3xl"></i></div>
          <h3 className="text-indigo-800 font-bold mb-3 flex items-center gap-2"><i className="fas fa-wand-magic-sparkles"></i> AI Summary</h3>
          <div className="text-indigo-700/80 text-sm leading-relaxed whitespace-pre-wrap">{selectedDoc.summary || 'Summarizing...'}</div>
        </section>
        <section>
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Content</h3>
          <div className="text-slate-600 text-sm leading-relaxed bg-slate-50 p-4 rounded-xl border border-slate-100">
            {selectedDoc.type === DocType.PDF ? <div className="py-8 text-center text-slate-400"><i className="fas fa-file-pdf text-4xl mb-4"></i><p>PDF Content Analyzed</p></div> : <div className="whitespace-pre-wrap">{selectedDoc.content}</div>}
          </div>
        </section>
        <section className="pb-12 border-t pt-8">
          <div className="flex items-center justify-between mb-4">
             <h3 className="text-slate-800 font-bold flex items-center gap-2"><i className="fas fa-graduation-cap"></i> Ask your AI Tutor</h3>
             {!isOnline && <span className="text-[10px] font-bold text-rose-500 uppercase tracking-tighter">Requires Internet</span>}
          </div>
          <div className="space-y-4">
            {aiResponse && <div className="bg-white border-2 border-indigo-100 p-4 rounded-2xl"><div className="text-xs font-bold text-indigo-400 uppercase mb-2">AI Answer</div><p className="text-sm text-slate-700 leading-relaxed">{aiResponse}</p></div>}
            <div className={`flex gap-2 transition-opacity ${!isOnline ? 'opacity-50 pointer-events-none' : ''}`}>
              <input type="text" placeholder={isOnline ? "Ask anything about this document..." : "Connect to internet to use AI"} className="flex-1 p-3 bg-slate-100 rounded-xl focus:ring-2 focus:ring-indigo-200 outline-none text-sm" value={aiQuestion} onChange={(e) => setAiQuestion(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleAskAI()} disabled={!isOnline} />
              <button onClick={handleAskAI} disabled={isProcessingAI || !aiQuestion || !isOnline} className="w-12 h-12 bg-indigo-600 text-white rounded-xl flex items-center justify-center shadow-lg shadow-indigo-100 disabled:opacity-50">
                {isProcessingAI ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-paper-plane"></i>}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

export default App;
