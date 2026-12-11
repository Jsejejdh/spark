import unittest
from unittest.mock import patch
from gd import llm
from gd.session import GDSession
from gd.report import build_report

class RoutingTests(unittest.TestCase):
    def test_distribution(self):
        for providers in [['openai','gemini','groq'], ['gemini'], []]:
            with patch.object(llm,'cloud_providers',return_value=providers):
                s=GDSession('AI','watch',3,participant_count=5,custom_personalities=['Critical thinker'])
                self.assertEqual([a['provider'] for a in s.agents], [providers[i%len(providers)] if providers else 'ollama' for i in range(5)])
                self.assertEqual(s.agents[0]['personality'],'Critical thinker')
    def test_full_flow(self):
        with patch.object(llm,'cloud_providers',return_value=[]), patch.object(llm,'installed_ollama_models',return_value=[]), patch.object(llm.lmstudio,'models',return_value=[]):
            for mode in ['watch','join']:
                for count in range(2,9):
                    s=GDSession('AI',mode,3,participant_count=count)
                    s.start()
                    for _ in range(50):
                        if s.phase=='done': break
                        if s.waiting_for_student(): s.student_turn('')
                        else: s.step()
                    self.assertEqual(s.phase,'done')
    def test_fallback(self):
        with patch.object(llm,'cloud_providers',return_value=['openai','gemini']), patch.object(llm,'installed_ollama_models',return_value=['gemma2:2b']), patch.object(llm.ProviderConfig,'get_provider_config',return_value={'model':'test'}), patch.object(llm.lmstudio,'models',return_value=[]), patch.dict('os.environ',{'PREFER_LOCAL':'0'}), patch.object(llm,'chat',side_effect=[RuntimeError(),RuntimeError(),'Local answer.']) as chat:
            s=GDSession('AI','watch',3)
            t=s._agent_speaks('rohan','opening')
            self.assertEqual([c.args[0] for c in chat.call_args_list],['openai','gemini','ollama'])
            self.assertEqual(t['model'],'ollama: gemma2:2b')
    def test_lmstudio_order(self):
        with patch.object(llm,'cloud_providers',return_value=['openai']), patch.object(llm,'installed_ollama_models',return_value=['gemma2:2b']), patch.object(llm.lmstudio,'models',return_value=['local-model']), patch.object(llm.ProviderConfig,'get_provider_config',return_value={'model':'test'}):
            for flag, order in [('0',['openai','lmstudio','ollama']), ('1',['lmstudio','ollama','openai'])]:
                with patch.dict('os.environ',{'PREFER_LOCAL':flag,'LM_STUDIO_MODEL':''}):
                    self.assertEqual([p for p,_ in llm.candidates({'provider':'openai'})], order)


class ReportTests(unittest.TestCase):
    def finished(self, say):
        with patch.object(llm,'cloud_providers',return_value=[]), patch.object(llm,'installed_ollama_models',return_value=[]), patch.object(llm.lmstudio,'models',return_value=[]):
            s=GDSession('AI','join',3,student_name='Asha')
            s.start()
            while s.phase!='done':
                if s.waiting_for_student(): s.student_turn(say)
                else: s.step()
            return build_report(s)
    def test_rubric(self):
        quiet=self.finished('')
        active=self.finished('Priya, I disagree because, for example, data shows students need practical exposure to AI tools in every college today.')
        self.assertEqual(quiet['score'],0)
        self.assertGreater(active['score'],50)
        self.assertEqual(active['score'],sum(d['score'] for d in active['breakdown']))

if __name__=='__main__': unittest.main()
