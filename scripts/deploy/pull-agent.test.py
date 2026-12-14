import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('agent', Path(__file__).with_name('pull-agent.py'))
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)


class Selection(unittest.TestCase):
    def run_fixture(self, **changes):
        return dict(id=1, head_sha='a'*40, head_branch='main', event='push',
                    head_repository={'full_name': agent.REPO}) | changes

    def select(self, runs, success=True):
        return agent.candidate('a'*40, runs, lambda _: [{'name': 'verify', 'conclusion': 'success' if success else 'failure'}])

    def test_selects_verified_main(self):
        self.assertEqual(self.select([self.run_fixture()])['id'], 1)

    def test_dispatch_must_target_production(self):
        self.assertIsNone(self.select([self.run_fixture(event='workflow_dispatch', display_title='ProjectOS staging')]))
        self.assertIsNotNone(self.select([self.run_fixture(event='workflow_dispatch', display_title='ProjectOS production')]))

    def test_rejects_failed_verification(self):
        self.assertIsNone(self.select([self.run_fixture()], success=False))

    def test_rejects_fork_pr_branch_and_old_commit(self):
        for update in [{'head_repository': {'full_name': 'other/fork'}}, {'event': 'pull_request'},
                       {'head_branch': 'staging'}, {'head_sha': 'b'*40}]:
            self.assertIsNone(self.select([self.run_fixture(**update)]))


if __name__ == '__main__':
    unittest.main()
