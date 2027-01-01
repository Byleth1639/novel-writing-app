import unittest
from unittest.mock import patch,MagicMock
from publisher import Room,allowed,allowed_live,handle

class PublishingTests(unittest.TestCase):
    def test_hosts(self):
        for host in ['https://munpia.com','https://www.munpia.com/write']:
            self.assertTrue(allowed(host,'munpia.com'))
        self.assertTrue(allowed('https://novelpia.com/write','novelpia.com'))
        for host in ['https://munpia.com.evil.com','https://user@munpia.com','http://munpia.com','https://localhost']:
            self.assertFalse(allowed(host,'munpia.com'))
        self.assertFalse(allowed_live('https://notbrowserbase.com'))
    def test_isolation(self):
        with self.assertRaises(ValueError):handle('other',{'op':'submit','key':'invalid'})
    def test_confirm(self):
        room=Room('novelpia.com','https://novelpia.com/write')
        self.addCleanup(room.pool.shutdown)
        page=room.page=MagicMock()
        page.url=room.url
        page.locator.return_value.inner_text.return_value='내 작품'
        submit=MagicMock()
        page.get_by_role.return_value.all.return_value=[submit]
        p=dict(marker='내 작품',title='제1화',text='원문',op='submit',confirm=True)
        room.ready=(page.url,p['marker'],p['title'],p['text'],MagicMock(),MagicMock())
        with patch('publisher.read',side_effect=['제1화','원문']):
            with self.assertRaises(ValueError):room.execute(dict(p,confirm=False))
            room.execute(p)
            with self.assertRaises(ValueError):room.execute(p)
        submit.click.assert_called_once()
    def test_wrong_work(self):
        room=Room('munpia.com','https://munpia.com/write')
        self.addCleanup(room.pool.shutdown)
        page=room.page=MagicMock()
        page.url=room.url
        page.locator.return_value.inner_text.return_value='다른 작품'
        with self.assertRaises(ValueError):room.execute(dict(marker='내 작품',title='1',text='원고',op='fill'))
