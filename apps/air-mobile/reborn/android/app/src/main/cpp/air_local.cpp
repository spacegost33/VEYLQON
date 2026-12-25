#include <jni.h>
#include <llama.h>
#include <vector>
#include <string>
#include <mutex>
#include <chrono>
#include <atomic>
#include <memory>
#include <algorithm>
static std::mutex mutex;
static llama_model* model=nullptr;
static std::string loadedPath;
static std::atomic<bool> cancelled(false);
using Clock=std::chrono::steady_clock;
struct Deadline { Clock::time_point end; };
static bool abort_run(void* p){return cancelled.load()||Clock::now()>static_cast<Deadline*>(p)->end;}
extern "C" JNIEXPORT void JNICALL Java_ai_airreborn_LocalModel_cancelNative(JNIEnv*,jobject){cancelled.store(true);}
extern "C" JNIEXPORT jbyteArray JNICALL Java_ai_airreborn_LocalModel_answerNative(JNIEnv* env,jobject,jstring jpath,jbyteArray question){
 std::lock_guard<std::mutex> lock(mutex);
 cancelled.store(false);
 Deadline deadline{Clock::now()+std::chrono::seconds(18)};
 const char* raw=env->GetStringUTFChars(jpath,nullptr);
 if(!raw)return nullptr;
 std::string path(raw);env->ReleaseStringUTFChars(jpath,raw);
 const int len=env->GetArrayLength(question);
 if(len<=0||len>4000)return nullptr;
 std::string q(len,'\0');env->GetByteArrayRegion(question,0,len,reinterpret_cast<jbyte*>(q.data()));
 static bool inited=false;if(!inited){llama_backend_init();inited=true;}
 if(model&&loadedPath!=path){llama_model_free(model);model=nullptr;}
 if(!model){auto mp=llama_model_default_params();mp.n_gpu_layers=0;model=llama_model_load_from_file(path.c_str(),mp);loadedPath=path;}
 if(!model||abort_run(&deadline))return nullptr;
 const auto* vocab=llama_model_get_vocab(model);
 const auto* templ=llama_model_chat_template(model,nullptr);
 if(!templ)return nullptr;
 llama_chat_message messages[]={{"system","You are AIR, a concise helpful assistant. Speak naturally in a calm tactical style. Address the user as sir. Never claim you executed a device action. Say if uncertain."},{"user",q.c_str()}};
 std::vector<char> prompt(16384);
 auto sz=llama_chat_apply_template(templ,messages,2,true,prompt.data(),prompt.size());
 if(sz<=0||sz>=(int)prompt.size())return nullptr;
 std::vector<llama_token> tokens(768);
 int nt=llama_tokenize(vocab,prompt.data(),sz,tokens.data(),tokens.size(),true,true);
 if(nt<=0||nt>660)return nullptr; tokens.resize(nt);
 auto cp=llama_context_default_params();cp.n_ctx=1024;cp.n_batch=768;cp.n_ubatch=256;cp.n_threads=2;cp.n_threads_batch=2;cp.abort_callback=abort_run;cp.abort_callback_data=&deadline;
 std::unique_ptr<llama_context,decltype(&llama_free)> ctx(llama_init_from_model(model,cp),llama_free);
 if(!ctx)return nullptr;
 std::unique_ptr<llama_batch_ext,decltype(&llama_batch_ext_free)> batch(llama_batch_ext_init(ctx.get()),llama_batch_ext_free);
 if(!batch)return nullptr;
 auto add=[&](llama_token token,llama_pos pos,bool output){
   auto idx=llama_batch_ext_add_token(batch.get(),0,token);
   return idx>=0&&llama_batch_ext_set_pos(batch.get(),idx,&pos)&&llama_batch_ext_set_output_logits(batch.get(),idx,output);
 };
 for(int i=0;i<nt;++i)if(!add(tokens[i],i,i==nt-1))return nullptr;
 if(llama_process(ctx.get(),LLAMA_PROCESS_TYPE_DECODE,batch.get())!=0)return nullptr;
 std::unique_ptr<llama_sampler,decltype(&llama_sampler_free)> sampler(llama_sampler_chain_init(llama_sampler_chain_default_params()),llama_sampler_free);
 if(!sampler)return nullptr;llama_sampler_chain_add(sampler.get(),llama_sampler_init_greedy());
 std::string out;
 for(int i=0;i<80&&!abort_run(&deadline);++i){
    auto token=llama_sampler_sample(sampler.get(),ctx.get(),-1);
    if(llama_vocab_is_eog(vocab,token))break;
    char piece[1024];int n=llama_token_to_piece(vocab,token,piece,sizeof(piece),0,false);
    if(n<=0||n>(int)sizeof(piece))break;
    out.append(piece,n);
    llama_batch_ext_clear(batch.get());
    if(!add(token,nt+i,true))break;
    if(llama_process(ctx.get(),LLAMA_PROCESS_TYPE_DECODE,batch.get())!=0)break;
 }
 if(cancelled.load()||out.empty())return nullptr;
 auto result=env->NewByteArray(out.size());env->SetByteArrayRegion(result,0,out.size(),reinterpret_cast<const jbyte*>(out.data()));return result;
}
